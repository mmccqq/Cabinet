const wait = (ms) =>
  window.__TAURI__.core.invoke("workspace", {
    request: { method: "smokeWait", ms },
  });
const buttons = () =>
  [...document.querySelectorAll("button")].filter((b) => b.offsetWidth > 0);
const click = async (text) => {
  const b = buttons().find(
    (x) =>
      x.innerText.trim().startsWith(text) ||
      x.querySelector(".grow")?.innerText.trim() === text,
  );
  if (!b) throw new Error("Missing " + text);
  b.click();
  await wait(180);
};
const check = (s) => {
  if (!document.body.innerText.includes(s)) throw new Error("Missing " + s);
};
try {
  check("Workflow Demo");
  await click("Open inbox");
  await click("Choose your briefing preferences");
  document.querySelector(".choice").click();
  await wait(100);
  await click("Save response");
  check("Partial");
  document.querySelector(".close").click();
  await wait(100);
  await click("History");
  check("Partial");
  await click("Workflow Demo");
  check("Chat with lead");
  await click("Agents");
  check("Add agent");
  await click("Knowledge");
  await click("Reviewer guide");
  check("First-time setup");
  document.querySelector(".close").click();
  await wait(100);
  document.querySelectorAll(".sub .nav")[3].click();
  await wait(140);
  document.querySelector("main .line").click();
  await wait(220);
  if (
    !document.querySelector(".document") ||
    document.querySelector(".document script")
  )
    throw new Error("Report failed");
  document.querySelector(".close").click();
  await wait(100);
  await click("Workflow Demo");
  await click("Initiatives");
  await click("Phase 1 desktop");
  check("Verify the packaged Mac app");
  if (document.querySelector(".toast"))
    throw new Error(document.querySelector(".toast").innerText);
  document.querySelector(".close").click();
  await wait(180);
  // The second registered project is the checkout with the local Codex thread.
  document.querySelectorAll(".projects .nav.name")[1].click();
  await wait(180);
  await click("Messages");
  check("Conversations");
  for (let i = 0; i < 25 && !document.querySelector(".session"); i++)
    await wait(350);
  const sessions = [...document.querySelectorAll(".session")];
  if (
    !sessions.length ||
    !sessions.every((s) => s.querySelector("b")?.innerText.startsWith("Codex"))
  )
    throw new Error("Expected only Codex threads");
  sessions[0].click();
  for (let i = 0; i < 25 && !document.querySelector(".bubble"); i++)
    await wait(350);
  if (
    !document.querySelector(".bubble") ||
    !document.querySelector(".composer")
  )
    throw new Error("No conversation or composer");
  check("Queue message");
  return "PASS · Tauri, session reader and composer, WKWebView, two project imports, decision history, roles, Markdown and HTML reports, initiatives";
} catch (error) {
  return String(error) + " · " + document.querySelector("header")?.innerText;
}
