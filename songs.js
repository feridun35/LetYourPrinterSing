/* Hazır şarkılar: hepsi kamu malı melodiler, yazıcının iki motoru için elle düzenlendi.
 * Melodi A motoruna (C4–A5), bas B motoruna (G2–B3) oturur; ikisi de hareketle çalma aralığında
 * (G2–G6), yani hiçbir nota katlanmaz ve aynı anda en fazla iki nota çalar.
 * Yazım: NOTA/VURUŞ, r = sus. tempo = dakikadaki vuruş. by: [İngilizce, Türkçe]. */
(function () {
'use strict';
const bar = (pat, n) => Array(n).fill(pat).join(' | ');
const oct = (lo, hi) => bar(`${lo}/.5 ${hi}/.5`, 4);   // bir ölçü oktav bas

window.SONGS = [
  {
    id: 'ode', title: 'Ode to Joy', by: ['L. van Beethoven, 1824', 'L. van Beethoven, 1824'], tempo: 132,
    melody: 'E5 E5 F5 G5 | G5 F5 E5 D5 | C5 C5 D5 E5 | E5/1.5 D5/.5 D5/2 | E5 E5 F5 G5 | G5 F5 E5 D5 | C5 C5 D5 E5 | D5/1.5 C5/.5 C5/2',
    bass: 'C3/2 E3/2 | G2/2 B2/2 | C3/2 E3/2 | G2/2 G2/2 | C3/2 E3/2 | G2/2 B2/2 | C3/2 E3/2 | G2/2 C3/2',
  },
  {
    id: 'elise', title: 'Für Elise', by: ['L. van Beethoven, 1810', 'L. van Beethoven, 1810'], tempo: 380,   // vuruş = on altılık
    melody: 'E5 D#5 | E5 D#5 E5 B4 D5 C5 | A4/2 r C4 E4 A4 | B4/2 r E4 G#4 B4 | C5/2 r E4 E5 D#5 | E5 D#5 E5 B4 D5 C5 | A4/2 r C4 E4 A4 | B4/2 r E4 C5 B4 | A4/4',
    bass: 'r/2 | r/6 | A2 E3 A3 r/3 | E3 G#3 B3 r/3 | A2 E3 A3 r/3 | r/6 | A2 E3 A3 r/3 | E3 G#3 B3 r/3 | A2/4',
  },
  {
    id: 'korobeiniki', title: 'Korobeiniki', by: ['Russian folk song, 1861', 'Rus halk şarkısı, 1861'], tempo: 150,
    melody: 'E5/1 B4/.5 C5/.5 D5/1 C5/.5 B4/.5 | A4/1 A4/.5 C5/.5 E5/1 D5/.5 C5/.5 | B4/1.5 C5/.5 D5/1 E5/1 | C5/1 A4/1 A4/2 | r/.5 D5/1 F5/.5 A5/1 G5/.5 F5/.5 | E5/1.5 C5/.5 E5/1 D5/.5 C5/.5 | B4/1 B4/.5 C5/.5 D5/1 E5/1 | C5/1 A4/1 A4/2',
    bass: [oct('E3', 'B3'), oct('A2', 'A3'), oct('E3', 'B3'), oct('A2', 'A3'), oct('D3', 'A3'), oct('C3', 'G3'), oct('E3', 'B3'), oct('A2', 'A3')].join(' | '),
  },
  {
    id: 'mountain-king', title: 'In the Hall of the Mountain King', by: ['E. Grieg, 1875', 'E. Grieg, 1875'], tempo: 260,   // vuruş = sekizlik
    melody: 'B4 C#5 D5 E5 F#5 D5 F#5/2 | F5 C#5 F5/2 E5 C5 E5/2 | B4 C#5 D5 E5 F#5 D5 F#5 B5 | A5 F#5 D5 F#5 A5/4 | B4 C#5 D5 E5 F#5 D5 F#5/2 | F5 C#5 F5/2 E5 C5 E5/2 | B4 C#5 D5 E5 F#5 D5 F#5 B5 | A5 F#5 D5 F#5 A5/4',
    bass: bar('B2/2 F#3/2 B2/2 F#3/2 | C#3/2 C#3/2 C3/2 C3/2 | B2/2 F#3/2 B2/2 F#3/2 | F#3/2 C#3/2 F#3/4', 2),
  },
  {
    id: 'jingle', title: 'Jingle Bells', by: ['J. L. Pierpont, 1857', 'J. L. Pierpont, 1857'], tempo: 160,
    melody: 'E5 E5 E5/2 | E5 E5 E5/2 | E5 G5 C5/1.5 D5/.5 | E5/4 | F5 F5 F5/1.5 F5/.5 | F5 E5 E5 E5/.5 E5/.5 | E5 D5 D5 E5 | D5/2 G5/2 | E5 E5 E5/2 | E5 E5 E5/2 | E5 G5 C5/1.5 D5/.5 | E5/4 | F5 F5 F5/1.5 F5/.5 | F5 E5 E5 E5/.5 E5/.5 | G5 G5 F5 D5 | C5/4',
    bass: 'C3/2 G2/2 | C3/2 G2/2 | C3/2 G2/2 | C3/2 G2/2 | F3/2 C3/2 | C3/2 G2/2 | D3/2 A2/2 | G2/2 D3/2 | C3/2 G2/2 | C3/2 G2/2 | C3/2 G2/2 | C3/2 G2/2 | F3/2 C3/2 | C3/2 G2/2 | G2/2 D3/2 | C3/4',
  },
  {
    id: 'birthday', title: 'Happy Birthday', by: ['Traditional', 'Geleneksel'], tempo: 110,
    melody: 'G4/.75 G4/.25 | A4 G4 C5 | B4/2 G4/.75 G4/.25 | A4 G4 D5 | C5/2 G4/.75 G4/.25 | G5 E5 C5 | B4 A4 F5/.75 F5/.25 | E5 C5 D5 | C5/3',
    bass: 'r/1 | C3/3 | G2/3 | G2/3 | C3/3 | C3/3 | F3/3 | C3/2 G2/1 | C3/3',
  },
  {
    id: 'twinkle', title: 'Twinkle, Twinkle, Little Star', by: ['Traditional', 'Geleneksel'], tempo: 120,
    melody: 'C5 C5 G5 G5 | A5 A5 G5/2 | F5 F5 E5 E5 | D5 D5 C5/2 | G5 G5 F5 F5 | E5 E5 D5/2 | G5 G5 F5 F5 | E5 E5 D5/2 | C5 C5 G5 G5 | A5 A5 G5/2 | F5 F5 E5 E5 | D5 D5 C5/2',
    bass: 'C3/4 | F3/2 C3/2 | F3/2 C3/2 | G2/2 C3/2 | C3/2 G2/2 | C3/2 G2/2 | C3/2 G2/2 | C3/2 G2/2 | C3/4 | F3/2 C3/2 | F3/2 C3/2 | G2/2 C3/2',
  },
  {
    id: 'greensleeves', title: 'Greensleeves', by: ['Traditional English', 'Geleneksel İngiliz'], tempo: 220,   // vuruş = sekizlik
    melody: 'A4/1 | C5/2 D5/1 E5/1.5 F5/.5 E5/1 | D5/2 B4/1 G4/1.5 A4/.5 B4/1 | C5/2 A4/1 A4/1.5 G#4/.5 A4/1 | B4/2 G#4/1 E4/2 A4/1 | C5/2 D5/1 E5/1.5 F5/.5 E5/1 | D5/2 B4/1 G4/1.5 A4/.5 B4/1 | C5/1.5 B4/.5 A4/1 G#4/1.5 F#4/.5 G#4/1 | A4/5',
    bass: 'r/1 | A2/6 | G2/6 | A2/6 | E3/6 | A2/6 | G2/6 | A2/3 E3/3 | A2/5',
  },
];
})();
