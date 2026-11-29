# Ultimate Game Shed

One website for all your games. Add a game to `games/` and it appears on the homepage. There is no list to edit.

## First-time setup
1. On GitHub, create a new **public** repository, for example `Myarcade`.
2. Unzip the download. Choose **Add file > Upload files**, then drag in everything *inside* the `arcade` folder (not the folder itself). Commit.
3. Go to **Settings > Pages**. Under "Build and deployment" choose **Deploy from a branch**, then `main` and `/ (root)`. Save.
4. After a few minutes your site is at `https://chadalowe.github.io/Myarcade/`.

Don't add a `.nojekyll` file. GitHub's built-in Jekyll step is what builds the game list.

## Add a game

**Single HTML file (easiest, works well on a phone):** open the `games` folder on GitHub, choose **Add file > Upload files**, and upload e.g. `space-race.html`.

**A game with images, sounds or other files:** on a computer, open the `games` folder, choose **Add file > Upload files** and drag the whole game folder in.

    games/
      space-race.html          <- single-file game
      maze-runner/             <- folder game
        index.html
        thumbnail.png          <- optional cover picture
        info.json              <- optional details

**No upload button for your file?** Choose **Add file > Create new file**, type `maze-runner/index.html` as the name while inside `games`, and paste the code. The `/` creates the folder.

Commit, wait a few minutes, then refresh.

## Names, categories and covers
The name comes from the game's `<title>` tag, or the file or folder name if it has none.

You can add these lines inside a game's `<head>`:

    <meta name="description" content="Race through space.">
    <meta name="game:category" content="Racing">

Or, without touching the game, add `info.json` to its folder (for a single file, name it `space-race.json` beside `space-race.html`). Every line is optional:

    {
      "title": "Space Race",
      "category": "Racing",
      "description": "Race through space.",
      "featured": true,
      "added": "2026-11-29",
      "hidden": false
    }

- `featured` puts the game in the big spot at the top.
- `added` sorts newer games first. Undated games follow in A to Z order.
- `hidden` takes it off the homepage (the direct file link still works).

Covers: put `thumbnail.png` (or `.jpg`, `.webp`, `.gif`) in the game's folder. For a single file use `space-race.png`. A 4:3 picture such as 800 x 600 fits best. Without one, the game gets its own pixel creature.

## Site name
Edit `config.js`. The browser tab and homepage use it.

## If something is wrong
- **Game missing:** the HTML file must be directly in `games/` or in `games/game-name/`, not a folder deeper. Don't start names with `_` or `.`. Avoid folders called `vendor` or `node_modules`.
- **Images or sounds broken:** use relative paths (`sounds/jump.mp3`, not `/sounds/jump.mp3`). Capital letters must match exactly.
- **Not updating:** check the **Actions** tab for the Pages build, then refresh again.
- `star-catcher` is a sample. Delete it whenever you like.
