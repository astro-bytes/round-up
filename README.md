# Round Up

One scorekeeper for every game you play in rounds, like Golf, Skyjo, Five Crowns, Uno and Flip 7. Everyone adds points on their own phone.

Pick a game and its usual rules are filled in: who wins, when it ends, and extras like doubling in Skyjo. After each round everyone types in their points, and the app adds them up and finds the winner.

The host's phone runs the game and saves it. Other phones connect straight to it using WebRTC. PeerJS's free public server introduces them, so everyone needs internet to load the page and join.

- `index.html`: the page
- `game.js`: the rules and scoring
- `app.js`: this game's screens
- `core.js` and `style.css`: the connections, saved games, common screens and styles shared by Astrobytes games
- `peerjs.min.js` and `qrcode.js`: MIT-licensed libraries, listed in `THIRD-PARTY.txt`

There is no build step. Host these files on any static HTTPS site, such as GitHub Pages.

© 2026 Astrobytes. All rights reserved. An unofficial scorekeeper, not affiliated with the makers of any game.
