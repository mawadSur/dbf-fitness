<!-- movekit-import: written by the MoveKit importer, which rewrites this file on every run. Remove this line to keep your own edits. -->
# MoveKit clips

It holds 12 exercises from the MoveKit sample: 24 files, 19.3 MB.

## What is here

- `catalog.json`: every exercise with its metadata and its two files, `files.video` and `files.poster`. Each file's `path` is relative to this folder, for example `assets/ex106-video-<version>.mp4`.
- `status.json`: what the last run imported, what it could not get (`missing`), the files it no longer uses (`unused`), and where to get more.
- Both files carry `"generatedBy": "movekit-import"`: the importer never reads or writes a `catalog.json` or `status.json` without it, so a folder that has such files of its own needs another import folder (MOVEKIT_IMPORT_DIR).
- `assets/`: the videos and posters. A file's name changes when MoveKit corrects its clip, so look files up through `catalog.json`, never by a fixed name.

## Run it again

```sh
node movekit/import.mjs
```

Run it from the project root. A later run keeps the clips folder as long as this folder's `catalog.json` or `status.json` is there. It downloads only new or changed files, as long as this folder still holds the last run's files. Keep it between builds: commit it, or use a build cache that keeps it. Commit this folder only to a private repository: a public one publishes every file in it. A build that starts with empty folders, as on Vercel and most serverless hosts, downloads every file again, and each version of a file can be downloaded only a limited number of times a month (the count starts again at 00:00 UTC on the 1st), so such builds use up each file's downloads for the month. If the files are too heavy to commit and your host keeps no build cache, serve the clips from storage of your own.

The importer never deletes a file. When MoveKit replaces a clip, or the clips move to another folder, the files no longer used stay where they are: the run's summary names them and `status.json` lists them under `unused`, so you can delete them yourself when your app no longer reads them.

The key is read from `MOVEKIT_API_KEY` in the environment, then from `.env.local`, then from `.env`; with no key you get the sample. Once this folder holds exercises from your account, a run without the key stops and changes nothing.

## Serve the files from your app

The app ships or serves the clips itself, and never calls MoveKit while it runs. `catalog.json`, `status.json` and this README list every file you licensed: keep them out of anything you publish (a static folder, client code, an app download), and read the catalog at build time or on your server. Section 3 of the MoveKit licence lets you display and stream the clips to the users of your products, and MoveKit reads that as covering a web app that serves the clips it plays from its own site or storage, as long as the app offers no way to download them. The licence does not let you offer the clips as files: no download or export button, no download link, and no published list, directory listing or public repository of the files. The licence: https://movekit.com/license.

- A web app with a static folder (`public/` in Vite, Next.js and Create React App, `static/` in SvelteKit): put only the clips in it, with `MOVEKIT_ASSETS_DIR=public/movekit node movekit/import.mjs`. This folder keeps `catalog.json`, where each file's `path` then starts with `../public/movekit/`. The file's URL is `/movekit/` followed by its file name, the part of `path` after the last `/`, and a browser downloads only the clips it plays.
- A web app that bundles the clips from this folder: reference only the clips the app shows in its code. A glob over every file (in Vite, `import.meta.glob`) copies them all into the build and puts every file's URL in the app's code.
- React Native or Expo: keep this folder. Metro bundles a file only through a literal `require("./movekit/assets/...")`, so after each import generate a small module from `catalog.json` with one `require` for each clip the app shows, and play it with `expo-video`.
- iOS: add the clips the app shows to the app target as resources. Android: put them in `src/main/assets/` or `res/raw/`. Flutter: list them under `assets:` in `pubspec.yaml`.
- An app with its own server: serve the clips the app shows from that server, and read `catalog.json` from disk.

Every file a build or an app includes adds to its size: these 24 files are 19.3 MB. For a long list, include only the clips the app shows, or serve the clips from URLs on storage of your own.

## How the clips play

- Videos are H.264 (High profile) in MP4, 8-bit 4:2:0 (yuv420p), with no sound track. They are landscape and close to 16:9, and the exact size varies a little from clip to clip, so size the player at 16:9 and use `object-fit: contain` to show the whole frame.
- Posters are WebP images of each clip's first frame, at the video's size.
- Show the poster first, then play muted, looping and inline (`muted loop playsinline` on the web). With reduced motion on, or if a video fails, keep the poster.
- H.264 MP4 plays in every current browser and on iOS and Android. Some test browsers are built without H.264, older Playwright Chromium builds among them: there the video fails with `MEDIA_ERR_SRC_NOT_SUPPORTED` (`DEMUXER_ERROR_NO_SUPPORTED_STREAMS`) and the app keeps its poster. That is the test browser, not the file. For a browser test that plays the clips, use an installed Chrome (`channel: "chrome"` in Playwright) or Safari.
