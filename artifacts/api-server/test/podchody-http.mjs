// Uruchamiaj wyłącznie na lokalnej, odizolowanej instancji z kontem testowym.
import assert from "node:assert/strict";
import test from "node:test";

const port = Number(process.env.PYSNE_TEST_PORT);
const username = process.env.PYSNE_TEST_CREATOR;
const password = process.env.PYSNE_TEST_PASSWORD;
assert(Number.isInteger(port) && port > 0 && port <= 65535 && username && password,
  "Ustaw PYSNE_TEST_PORT, PYSNE_TEST_CREATOR i PYSNE_TEST_PASSWORD.");
const origin = `http://127.0.0.1:${port}`;

function session() {
  let cookie;
  return async (path, status, body) => {
    const response = await fetch(`${origin}/api/${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        ...(cookie ? { Cookie: cookie } : {}),
      },
      redirect: "error",
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    });
    const data = await response.json();
    assert.equal(response.status, status, `${path}: oczekiwano ${status}, otrzymano ${response.status}. ${data.error ?? ""}`);
    const setCookie = response.headers.get("set-cookie");
    if (setCookie) cookie = setCookie.split(";")[0];
    return data;
  };
}

test("Podchody: od publikacji przez Kreatora do wyniku gracza", async () => {
  const creator = session();
  const player = session();
  assert.equal((await creator("healthz", 200)).status, "ok");
  await player("analytics/filters", 401);
  await player("games", 401, {});
  const account = await creator("auth/admin-login", 200, { username, password });
  assert.equal(account.role, "admin");
  assert.equal((await creator("auth/session", 200)).id, account.id);
  await creator("analytics/filters", 403);
  const game = await creator("games", 201, {
    title: "Spacer nad Odrą",
    description: "Znajdź dwa punkty na bulwarach.",
    checkpoints: [
      { hint: "Odszukaj kotwicę.", lat: 53.425, lng: 14.564, answerCode: "KOTWICA" },
      { hint: "Podejdź do mostu.", lat: 53.423, lng: 14.563, answerCode: "MOST" },
    ],
  });
  assert.equal(game.charged, true);
  assert.equal(game.pinBalance, account.pinBalance - 1);
  const start = await player("games/join", 201, { code: game.joinCode, nickname: "Odkrywca" });
  assert.equal(start.current.position, 1);
  assert.equal(start.gameId, game.id);
  assert(!JSON.stringify(start).includes("MOST"));
  const attempt = (answer, status) => player("games/session/attempt", status, { gameId: game.id, answer });
  await attempt("MOST", 400);
  assert.equal((await attempt("KOTWICA", 200)).current.position, 2);
  assert.equal((await player("games/session?gameId=" + game.id, 200)).solvedCount, 1);
  const finish = await attempt("MOST", 200);
  assert.equal(finish.finished, true);
  assert.equal(finish.solvedCount, 2);
  assert.equal(finish.current, null);
  await attempt("MOST", 409);
  const report = (await creator("games", 200)).find(row => row.id === game.id);
  assert.equal(report.finishedCount, 1);
  assert.equal(report.playerCount, 1);
  assert.equal((await creator("auth/session", 200)).pinBalance, account.pinBalance - 1);
});
