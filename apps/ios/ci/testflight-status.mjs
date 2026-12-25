// Read-only status for this app. Never log Apple tokens or response bodies.
import { sign } from "node:crypto";
const app = "6850050158";
const { ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY } = process.env;
const encode = object => Buffer.from(JSON.stringify(object)).toString("base64url");
const url = new URL("https://api.appstoreconnect.apple.com/v1/builds");
url.search = new URLSearchParams({
  "filter[app]": app, sort: "-uploadedDate", limit: "8", include: "buildBetaDetail",
  "fields[builds]": "version,processingState,expired,usesNonExemptEncryption,buildBetaDetail",
  "fields[buildBetaDetails]": "internalBuildState",
});
async function lookup() {
  const now = Math.floor(Date.now() / 1000);
  const head = encode({ alg: "ES256", kid: ASC_KEY_ID, typ: "JWT" });
  const claims = encode({ iss: ASC_ISSUER_ID, iat: now, exp: now + 300, aud: "appstoreconnect-v1" });
  const body = head + "." + claims;
  const signature = sign("sha256", Buffer.from(body), {key: ASC_PRIVATE_KEY, dsaEncoding: "ieee-p1363"});
  const authorization = "Bearer " + body + "." + signature.toString("base64url");

  const response = await fetch(url, {headers: {authorization}, redirect: "error"});
  if (!response.ok) throw new Error("Apple build lookup error " + response.status);
  const {data, included} = await response.json();
  return {data, included};
}

const expected = process.argv[2];
const attempts = expected ? 24 : 1;
for (let attempt = 1; attempt <= attempts; attempt++) {
  const {data, included} = await lookup();
  for (const build of data) {
    if (expected && build.attributes.version !== expected) continue;
    const {version, processingState, expired, usesNonExemptEncryption} = build.attributes;
    const ref = build.relationships?.buildBetaDetail?.data;
    const state = included?.find(d => d.id === ref?.id && d.type === ref?.type)?.attributes.internalBuildState;
    console.log("TestFlight build", version, processingState, expired ? "EXPIRED" : state,
      "usesNonExemptEncryption", usesNonExemptEncryption ?? "unset");
    if (!expected) continue;
    if (!expired && processingState === "VALID" && state === "IN_BETA_TESTING") process.exit(0);
    if (expired || ["FAILED", "INVALID"].includes(processingState) || state === "MISSING_EXPORT_COMPLIANCE")
      throw new Error("Check this build in App Store Connect before distribution.");
  }
  if (!expected) break;
  if (attempt === attempts) throw new Error("Uploaded. Check Apple processing status before retrying.");
  await new Promise(resolve => setTimeout(resolve, 25000));
}
