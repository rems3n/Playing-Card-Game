// Read-only status for this app. Never log Apple tokens or response bodies.
import { sign } from "node:crypto";
const app = "6850050158";
const { ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY } = process.env;
const encode = object => Buffer.from(JSON.stringify(object)).toString("base64url");
const now = Math.floor(Date.now() / 1000);
const head = encode({ alg: "ES256", kid: ASC_KEY_ID, typ: "JWT" });
const claims = encode({ iss: ASC_ISSUER_ID, iat: now, exp: now + 300, aud: "appstoreconnect-v1" });
const body = head + "." + claims;
const signature = sign("sha256", Buffer.from(body), {key: ASC_PRIVATE_KEY, dsaEncoding: "ieee-p1363"});
const authorization = "Bearer " + body + "." + signature.toString("base64url");

const url = new URL("https://api.appstoreconnect.apple.com/v1/builds");
url.search = new URLSearchParams({
  "filter[app]": app, sort: "-uploadedDate", limit: "8", include: "buildBetaDetail",
  "fields[builds]": "version,processingState,expired,usesNonExemptEncryption,buildBetaDetail",
  "fields[buildBetaDetails]": "internalBuildState",
});
const response = await fetch(url, {headers: {authorization}, redirect: "error"});
if (!response.ok) throw new Error("Apple build lookup error " + response.status);
const {data, included} = await response.json();
for (const build of data) {
  const {version, processingState, expired, usesNonExemptEncryption} = build.attributes;
  const ref = build.relationships?.buildBetaDetail?.data;
  const detail = included?.find(d => d.id === ref?.id && d.type === ref?.type);
  console.log("TestFlight build", version, processingState, expired ? "EXPIRED" : detail?.attributes.internalBuildState,
    "usesNonExemptEncryption", usesNonExemptEncryption ?? "unset");
}
