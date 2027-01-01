# How songs loop: a review page

The apps play a song round and round. This page lets you hear only the place where it starts again, and choose how it should go there:

1. **Leave it**
2. **Breathe**: one more bar, the last note held on, then a rest
3. **Two endings**: one more bar, with a chord that leads back while Loop is on and the home chord while it is off (`<measure type="loop">` and
   `type="end"`, `docs/HYMNAL_SPEC.md` §11.4); a song that ends on such a chord already keeps it for the loop
4. **Shorter**: the last note stops a beat earlier, or the last bar is left out while Loop is on
5. **Swap the last bar**: the last bar is the ending already and stays for Loop off; with Loop on a bar like it, with a chord that leads back,
   takes its place, so no bar is added

From `hymnsforandroid/`, with the web app built (`python3 tools/web/build.py`) and served on port 8091:

```bash
PW=$(npm root -g)/playwright node tools/loop-review/survey.cjs BF                                  # which songs of a book are one bar short of whole phrases
PW=$(npm root -g)/playwright node tools/loop-review/build.cjs temp/loop-review BF336 BF497     # makes data.json: every option as a whole sheet
python3 tools/loop-review/serve.py temp/loop-review                                            # http://localhost:8778/
python3 tools/loop-review/apply.py temp/loop-review [--write]                                    # the answers into sheetMei/
```

`variants.js` makes the options (text changes at the end of the sheet only), `build.cjs` measures them with the web app's own player and leaves out
those that change nothing, `review.html` plays them. The answers are in `state.json` (`{id: {pick, chord, note, done}}`); `data.json` holds the
sheet for each, and the `md5` of the sheet it was made from: do not put an answer into a sheet that has changed since.
