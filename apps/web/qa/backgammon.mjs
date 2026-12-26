// Run with a local web + game server, as described in qa/README.md.
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";

const browser = process.env.BROWSER === "webkit"
  ? await webkit.launch({ executablePath: process.env.WK_PATH })
  : await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const base = process.env.BASE_URL ?? "http://localhost:3000";
const errors = [];
const button = (page, name) => page.getByRole("button", { name, exact: typeof name === "string" });
async function player(width, height) {
  const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true });
  page.setDefaultTimeout(15000);
  page.on("pageerror", err => errors.push(err.message));
  return page;
}

async function layout(page) {
  const issues = await page.evaluate(() => {
    const issues = [];
    if (document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight)
      issues.push("Page scrolls");
    for (const el of document.querySelectorAll(".bg-point,.bg-actions button,.bg-table header > *,.bg-player,.bg-dice,.bg-tray,.desk-bar")) {
      const r = el.getBoundingClientRect();
      if (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1)
        issues.push("Off screen: " + el.outerHTML.slice(0,90));
      if (el.matches("button:enabled,a") && (r.height < 44 || (!el.matches(".bg-point") && r.width < 44)))
        issues.push("Small control: " + el.outerHTML.slice(0,90));
    }
    for (const tray of document.querySelectorAll(".bg-tray")) {
      if (tray.textContent !== tray.dataset.off + "/15 off" ||
          tray.querySelectorAll(".bg-rack i").length !== 15 ||
          tray.querySelectorAll("[data-filled=true]").length !== Number(tray.dataset.off))
        issues.push("Wrong tray fill");
    }
    const controls = document.querySelector(".bg-controls").getBoundingClientRect();
    const board = document.querySelector(".bg-frame").getBoundingClientRect();
    const footer = document.querySelector(".desk-bar").getBoundingClientRect();
    if (footer.bottom>board.top+1 && Math.max(board.bottom,controls.bottom)>footer.top+1)
      issues.push("Covered by toolbar");
    for (const el of document.querySelectorAll(".desk-bar button,.bg-table header button,.bg-table header a,.bg-tray:enabled,.bg-actions button")) {
      const r = el.getBoundingClientRect();
      if (r.width && !el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)))
        issues.push("Unreachable: " + el.outerHTML.slice(0,90));
    }
    for (const el of document.querySelectorAll(".bg-point .bg-stone")) {
      const point = el.closest(".bg-point").getBoundingClientRect();
      const piece = el.getBoundingClientRect();
      if (piece.top<point.top-1 || piece.bottom>point.bottom+1 || piece.width>point.width+1)
        issues.push("Checker outside its point");
    }
    const colors = [...document.querySelectorAll(".bg-half")].map(half =>
      new Set([...half.children].map(el => getComputedStyle(el,"::before").backgroundColor)).size);
    if (colors.join() !== "2,2") issues.push("Missing alternating points");
    return issues;
  });
  assert.deepEqual(issues, [], JSON.stringify(page.viewportSize()) + ": " + issues.join(", "));
}

const host = await player(390,844), guest = await player(844,390);
try {
  await host.goto(base + "/?game=backgammon");
  await host.locator(".bg-art").waitFor();
  await host.locator(".connection-dot.online").waitFor({state:"attached"});
  const game = host.getByLabel("Game", {exact:true});
  await game.selectOption("hearts");
  await host.locator(".ca-fan").waitFor();
  await game.selectOption("backgammon");
  await host.locator(".bg-art").waitFor();
  await host.locator(".connection-dot.online").waitFor({state:"attached"});
  assert.equal(await host.locator(".ca-fan").count(), 0);
  await host.getByLabel("Your name").fill("Ada");
  await button(host,/Create a private table/).tap();
  await host.waitForURL(/\/room\//);
  await guest.goto(host.url());
  await guest.locator(".connection-dot.online").waitFor({state:"attached"});
  await guest.getByLabel("Your name").fill("Max");
  await button(guest,/Join and mark me ready/).tap();
  await button(host,/Start game/).tap();
  for (const p of [host,guest]) {
    await p.locator(".bg-frame").waitFor();
    assert.equal(await p.locator(".bg-point").count(), 24);
    assert.equal(await p.locator(".bg-tray").count(),2);
    await button(p,"Rules").tap();
    await button(p,"Got it").tap();
  }
  await button(host,"Chat").tap();
  await host.getByPlaceholder("Type a message...").fill("Ready to roll");
  await button(host,"Send").tap();
  await host.getByText("Ready to roll").waitFor();
  await button(host,"Back to game").tap();
  await button(guest,"Chat").tap();
  await guest.getByText("Ready to roll").waitFor();
  await button(guest,"Back to game").tap();
  console.log("Board selection, two-seat game, rules and chat passed");
  for (const [width,height] of [[320,568],[360,640],[375,667],[390,844],[430,932],[568,320],[844,294],[667,375],[844,390],[932,430]]) {
    await host.setViewportSize({width,height});
    await host.waitForFunction(w => innerWidth === w,width);
    await layout(host);
  }
  console.log("Ten phone layouts passed");
  await host.setViewportSize({width:375,height:667});
  let rotated = false;
  const current = await host.locator(".bg-player:last-child").getAttribute("data-active");
  let [active, waiting] = current === "true" ? [host,guest] : [guest,host];
  const rounds = Number(process.env.TURNS || 4);
  for (let turn = 0; turn < rounds; turn++) {
    if (turn) {
      await button(active,"Roll dice").tap();
      await active.locator(".bg-throw").waitFor({state:"attached"});
      assert.equal(await active.locator(".bg-flight").count(),2);
    }
    await active.locator(".bg-dice .bg-die").first().waitFor();
    let undo = turn === 0;
    while (true) {
      const end = button(active,/^(Pass|End turn)$/);
      const again = button(active,"Play again");
      if (await again.count()) break;
      if (await end.count()) {
        await layout(active);
        await end.tap();
        break;
      }
      const unused = await active.locator(".bg-dice [data-used=false]").count();
      if (!await active.locator("[data-target=true]").count())
        await active.locator(".bg-point[data-source=true]").first().tap();
      const bear = button(active,"Bear off");
      if (await bear.count() && await bear.isEnabled()) {
        const tray = active.locator(".bg-player[data-own=true] .bg-tray");
        const before = Number(await tray.getAttribute("data-off"));
        assert(await tray.isEnabled());
        if (!rotated) {
          const {width,height} = active.viewportSize();
          await active.setViewportSize({width:height,height:width});
          await active.waitForFunction(w=>innerWidth===w,height);
          await layout(active);
          assert(await tray.isEnabled());
          rotated = true;
          console.log("Bear-off selection survived rotation");
        }
        await tray.tap();
        await active.waitForFunction(n=>Number(document.querySelector(".bg-player[data-own=true] .bg-tray").dataset.off) === n+1, before);
        await layout(active);
      }
      else await active.locator(".bg-point[data-target=true]").first().tap();
      await active.waitForFunction(n => document.querySelectorAll(".bg-dice [data-used=false]").length < n,unused);
      if (undo) {
        await button(active,"Undo").tap();
        await active.waitForFunction(n => document.querySelectorAll(".bg-dice [data-used=false]").length === n,unused);
        undo = false;
      }
    }
    if (await button(active,"Play again").count()) {
      assert(rotated);
      const url = active.url();
      await button(active,"Play again").tap();
      await button(waiting,"Play again").tap();
      for (const p of [active,waiting]) {
        await p.waitForURL(u=>u.href!==url && u.href.includes("/game/"));
        await p.locator(".bg-frame").waitFor();
      }
      console.log("Rematch passed after",turn+1,"turns");
      break;
    }
    [active,waiting] = [waiting,active];
    if (turn % 10 === 0) console.log("Completed turn",turn+1);
  }
  assert.deepEqual(errors,[]);
  console.log("Backgammon touch checks passed");
} catch (error) {
  for (const page of [host,guest]) console.error(await page.locator("body").innerText());
  throw error;
} finally {
  await browser.close();
}
