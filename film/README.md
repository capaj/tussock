# The launch film

Everything the launch film of Tussock is made from, except what is too big for a repository. The film runs 68.7 s at 60 pictures a second:

| Time | What | Made with |
|---|---|---|
| 0–14 s | the headset in the dark, the question, the flight into the lenses | [Bloodshot](https://github.com/anomalyco/bloodshot), path-traced: `blood/tussock_intro.blood` |
| 14–61.8 s | 25 shots of the game, each on a beat of the song | the game itself, filmed picture by picture: `studio/shoot.mjs`, `studio/stage.js`, `studio/scenes/` |
| 61.8–68.7 s | logo, date, store | Bloodshot, path-traced: `blood/tussock_outro.blood` |

The cut is done in Bloodshot's editor (`studio/assemble.py`), the sound by `studio/mix.py`.

## Making it again

It needs Linux, a real graphics card, Chrome, ffmpeg, clang 19, Bun, Node, uv and about 60 GB. Work in a copy, because the scripts put everything beside themselves:

```sh
mkdir -p .cache/film && cp -r film/. .cache/film/ && cd .cache/film
./setup.sh                                          # Bloodshot, libraries, fonts, a clone of the game
```

**Models** for the opening and the ending:

```sh
bun studio/logo.ts > model/logo.json
cd model
venv/bin/python quest.py quest.glb && venv/bin/python quest.py quest-fine.glb --fine
venv/bin/python letters.py ../deps/fonts/Outfit.ttf 500 words.glb "Have you ever wondered|what it would feel like to mine|on your Meta Quest?"
venv/bin/python letters.py ../deps/fonts/Outfit.ttf 500 date.glb "available January 2027"
venv/bin/python logo.py logo.json logo.glb stones.png grass.png
cd .. && node model/store.mjs out/store.png 84
```

**Opening and ending**, one to two hours on 24 threads. `env.sh` sends the path tracing to the processor, because long jobs have hung the graphics card before:

```sh
(source ./env.sh && cd bloodshot && ./scripts/bloodshot build tussock_intro && ./scripts/bloodshot build tussock_outro && ./scripts/bloodshot build src/cli/project.blood)
studio/opening.sh; studio/ending.sh                 # finished parts are kept if you start them again
studio/clean.sh                                     # joins the parts and takes the grain out
```

**Shots.** The game runs on a clock that only moves when the camera asks for the next picture, so every shot comes out the same and never drops a picture. Each is drawn in 4K on Ultra, four moments to a picture:

```sh
(cd game && npx vite --port 5399 --strictPort --host 127.0.0.1) &
node studio/shoot.mjs slash --look                  # a quick sheet of small pictures: takes/look/slash.jpg
studio/all.sh one wake mine cart craft …            # full quality into takes/; the names are in studio/cut.py
```

`--q <preset>` films with another quality setting.

**Music.** The song comes from [ACE-Step 1.5](https://github.com/ace-step/ACE-Step-1.5), a music model that runs on the processor. The film uses `glam-27` and three bars of `glam-24`:

```sh
git clone https://github.com/ace-step/ACE-Step-1.5 music/ace && git -C music/ace checkout 2e59c9d
music/setup.sh && cd music && venv/bin/python gen.py jobs2.json takes && cd ..
bun studio/heard.ts                                 # the sounds of the game for every shot, by its own rules
music/venv/bin/python studio/mix.py out/film.wav
```

**The film:**

```sh
python3 studio/assemble.py out/final.mp4
PYTHONPATH=studio music/venv/bin/python studio/onbeat.py out/final.mp4 out/sound/bus/song.wav    # do the cuts sit on the beat?
music/venv/bin/python studio/flashes.py out/final.mp4 --whole                                    # does it flash too often?
```

To move a cut, change `studio/cut.py`; `studio/edit.md` says what happens on which beat.

## Whose is what

Bloodshot and ACE-Step are under the MIT licence, Open Image Denoise under the Apache licence 2.0, the fonts Outfit and Figtree under the SIL Open Font License. The model of the headset was built for this film from photographs. The names and logos of Meta belong to Meta: its [rules for trailers](https://developers.meta.com/horizon/resources/asset-guidelines/) and [for its brands](https://developers.meta.com/horizon/resources/publish-brand-guidelines/) apply. There is no official logo of the Meta Horizon Store, so the film shows the one of Meta Horizon with the word "Store" beside it.
