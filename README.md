# Halls of Beit Adah

A mean, light worker placement game about palace politics while the sea comes up the stairs, with a playable video game version for 2 to 4 players.

- **Play:** open `game/index.html` in a browser. There is nothing to install or build.
- **Rules:** [RULES.md](RULES.md), or the Rules button in the game.

| File | What it is |
|---|---|
| `game/engine.js` | The rules. Every balance number is in `CONFIG` and `CARDS` at the top |
| `game/ai.js` | The computer players |
| `game/ui.js`, `game/style.css` | The table and its controls |
| `game/art.js` | All the pictures, drawn as SVG |
| `tools/test.js` | Rules checks: `node tools/test.js` |
| `tools/simulate.js` | Computer players against each other, with balance numbers |
| `tools/tune.js` | Improves the computer players' judgement through self-play |
