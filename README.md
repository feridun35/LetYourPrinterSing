# LetYourPrinterSing

Make your Bambu Lab 3D printer play any song by moving its motors.

Pick a song, choose your printer, listen to a preview and download a ready-to-print file. Everything runs in your browser; your files are never uploaded.

> Status: not yet published. Planned address: https://feridun35.github.io/LetYourPrinterSing/

## How it works

A stepper motor that takes *f* steps per second hums at *f* Hz. Moving a belt at speed *v* mm/s with *s* steps per mm gives *f = v · s*, so the site plays each note by moving the toolhead at the matching speed.

The supported printers (P1S, P1P, X1 Carbon, X1E) are **CoreXY** machines. Motor A pulls the belts along x + y and motor B along x − y. One `G1` move can give the two motors different speeds, so the printer plays **two notes at once**:

- **Motor A:** the melody.
- **Motor B:** the bass.

Each motor keeps its note until the note ends; a voice is never handed to the other motor.

### Two styles

- **Loud** (default): the melody **vibrates** the toolhead. Every half period of a note is its own short `G1` back and forth along X, so the head shakes at the note's frequency instead of stepping at it. On a P1S this was 16–21 dB louder than gliding in a phone recording. It works from about 82 to 294 Hz (higher notes move less than one microstep and go silent), so the melody is moved into that range by octaves. The bass is added as a slow glide along Y inside the same moves, which also walks the head across the bed (±40 mm); a song without a bass glides an octave below the melody. Vibration uses the printer's full 20 000 mm/s² acceleration from Bambu's P1S profile and restores 10 000 afterwards.
- **Moving**: the original glide described above. The head travels around the bed and both voices keep their pitch, but it is much quieter.

The pitch depends on the steps-per-mm value. The site assumes **20 steps/mm**. The first guess was 80 (1.8° motors, 1/16 microstepping, 20-tooth GT2 pulleys), but at those speeds (3–7 mm/s) a P1S was barely audible; four times faster sounded clearly better. Bambu does not publish the real value. A recording of a real P1S at 20 steps/mm showed the melody one octave below the written notes, mostly within 10 cents, so the in-browser preview also plays an octave lower. To check your printer, print the **pitch test**: a C-major scale, then 2 s of A4 and 2 s of A5 as written, which a P1S sounds at about 220 Hz and 440 Hz. Measure the first long note with a tuner app and type the result into **Measured test note** (55–880 Hz, that is up to two octaves either way). Every song is then retuned by 220 / measured. The pitch test itself is always generated without correction, so measuring it again gives the true value.

## What the files do to the machine

**Song only** (`.gcode.3mf`, the same package Bambu Studio sends after slicing):

1. Lowers the bed and homes X and Y with the same lines as Bambu's own P1/X1 start G-code: `G380` bed probe moves, `G0 Z10`, `G28 X`. On P1S and X1C it also sends `M290 X40 Y40 Z2.6666666`, as their stock start G-code does.
2. Moves the toolhead to the bed centre (128, 128).
3. Plays the song with relative `G1` moves. **Loud** style: the head shakes in place by less than 0.2 mm and walks along Y at most 40 mm from the centre, at Bambu's P1S acceleration limit (20 000 mm/s², restored to 10 000 afterwards). **Moving** style: over the middle of the bed, **never more than 100 mm from the centre** (X and Y stay between 28 and 228 mm; a note starts by turning the motor if the remaining room would not last the whole note, so long notes are not cut by a turn), usually below 40 mm/s and capped at 60 mm/s (a note that would need more is played an octave lower); the printer allows 500 mm/s. Silences are `M400 P<ms>` waits, as in Bambu's own G-code.
4. Lowers the motor current back to Bambu's end-of-print value (P1 series).

There is no heating; the part, aux and chamber fans are switched off. The only extruder move is 0.002 mm back and 0.002 mm forward: Bambu Studio lists a filament only for a file that extrudes, and the printer silently skips a job without one. Nothing comes out of the nozzle. Keep the bed empty, and do not start the file while another print is running.

**Start sound** is a block for the top of *Machine start G-code*. It runs the same homing and song before the print heats up.

**End sound** is a block for the end of *Machine end G-code*:

- It plays after Bambu's end G-code has lowered the bed below the finished part.
- It is wrapped in `{if max_layer_z < 200} … {endif}`, so prints taller than 200 mm skip it and the head never sweeps over a tall part.
- It finishes by parking the head where Bambu does (X65 Y245, then Y265).

## The package

The `.gcode.3mf` mirrors a genuine Bambu Studio 2.2 export, byte for byte where it matters:

- **Zip layout:** data descriptors, flags `0x0808` / `0x0008`, a `0x9999` extra field, and stored PNGs. Bambu forum users report that re-zipped packages are not accepted.
- **G-code blocks:** `HEADER`, `CONFIG` and `EXECUTABLE`. The config block comes from a real P1S export with personal fields removed; without a full config block Bambu Studio cannot process a file that moves without printing.
- **Metadata:** `slice_info.config` with the printer model id, MD5, thumbnails and project settings.

The package holds no 3D object on purpose: Bambu Studio treats a `.gcode.3mf` as a sliced file (loads the G-code, opens Preview, enables **Print plate**) only when its model is empty. Adding an object makes Studio re-slice it and drop the song.

**Tested on a Bambu Lab P1S with Bambu Studio 2.9.2** (November 2026): open the file, go straight to **Print plate**, do not press **Slice plate**. Bambu Studio 2.5.0.66 crashed while opening any sliced-file package of this kind, even one built from its own slice; update Studio if that happens. If a printer ignores the file, the start or end sound always works, because it runs inside a normal print.

## Song sources

- Load a MIDI file.
- Load an MP3, WAV, OGG or M4A file. It is turned into notes in the browser with Spotify's Basic Pitch (first 120 s).
- Search the BitMidi library by name. Only your search words and the MIDI file you pick go to bitmidi.com.
- Pick one of 8 public-domain tunes arranged by hand for two motors.

Tracks are fitted to the playable range (G2–G6) by whole octaves, so melodies keep their shape.

## Run locally

It is a static site with no build step:

```bash
python -m http.server 8000
```

Then open http://localhost:8000.

Tests (Node 18+ and Chrome; dev tooling lives in `_kur/`, which is not published):

```bash
cd _kur && npm install && node test-engine.js test/tetris.mid && node test-browser.js
```

The engine test simulates every generated move and checks:

- the toolhead stays in the box,
- the speed limit holds,
- both motors' step rates match the notes within 10 cents,
- the total time matches the song,
- there are no short "chirps" at note boundaries.

## Credits

- [Basic Pitch](https://github.com/spotify/basic-pitch-ts) (Apache-2.0) and [TensorFlow.js](https://github.com/tensorflow/tfjs) (Apache-2.0, some files MIT): audio to notes
- [@tonejs/midi](https://github.com/Tonejs/Midi) (MIT): MIDI parsing
- [BitMidi](https://bitmidi.com): song search
- [a1-jukebox](https://github.com/savecharlie/a1-jukebox): the idea of a singing Bambu printer (no code used)
- [Bambu_music](https://github.com/otherpuppy7-beep/Bambu_music): the idea of playing a note by shaking the toolhead (no code used)
- Interface style from the author's MeshTexture project

See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). LetYourPrinterSing itself is released under the [MIT License](LICENSE).

by Feridun Oktar
