# Rhymealysis

**Colour-coded rhyme and assonance analysis for lyrics and poetry.** Try it at
[rhymealysis.com](https://rhymealysis.com).

Paste in a verse and every syllable is coloured by its vowel sound, so internal rhymes, multisyllabic
rhymes and assonance chains jump out at a glance — even when the spelling hides them
(_night_ / _light_ / _bite_ / _sky_ / _I_ all share one colour). Works in **English, Spanish, French,
German, Russian, Polish, Hindi, Bengali, Tamil, Filipino and Chinese**.

## Features

- **Rhymes only mode**: colour just the syllables that rhyme with something nearby (end rhymes,
  internal rhymes, multisyllabic and multi-word rhymes), instead of every vowel.
- **Several languages**: English (US), Spanish (Spain, Mexico), French (France, Québec), German,
  Russian, Polish, Hindi, Bengali (Bangladesh), Tamil, Filipino (Tagalog) and Mandarin Chinese
  (Simplified and Traditional), chosen per song from the menu above the lyrics. Each has its own vowel colours and
  legend.
- **Syllable-level colouring** for every vowel sound: for English, the 15 vowels of General American
  plus `-ing` endings as their own rhyme family; nasal vowels in French, long vowels and diphthongs
  in German, and so on.
- **Large pronunciation dictionaries** (125k–700k words per language), loaded in the background
  when a language is first used.
- **Pronunciation estimates for everything else**: slang, names and made-up words are read by a
  letter-to-sound model trained on each language's dictionary (shown with a dotted underline).
- **Lyric-friendly spelling handling**: any capitalisation, curly apostrophes, quoted words,
  hyphenated words, dropped g's (`rollin'`, `nothin`) and French elision (`l'amour`).
- **Rhyme builder**: highlight a few words in the coloured lyrics and click **Find rhymes**. The
  phrase's syllables can be split into words any way you like (click the breaks between them, or
  pick a split like `2 + 1`), and each word gets a column of words with the same vowels, most
  common first. Pick one from each column to build a line ("crazy night" → "lazy light"),
  shuffle, or copy it. **Match the ending** also requires each word to end on the same
  consonants as the syllable it replaces. Based on the author's earlier Python project, rhymer.
- **Word inspector**: hover over a word to see its IPA transcription, each syllable's vowel, its
  stress, and which words it rhymes with.
- **Vowel legend with focus mode**: click a sound to dim everything else and trace a single rhyme
  through the verse.
- **Tabs**: keep several songs open at once. **+** adds a song, **×** closes one, double-click a tab to
  rename it (otherwise it's named after its first line).
- **Autosave**: every tab is kept in the browser between visits.
- **Share links**: **Share** makes a link to the current song (copied for you); opening it adds the
  song to the other person's tabs.

## Getting started

Requires [Node.js](https://nodejs.org/) **22.22 or newer**.

```bash
npm install
npm run dev      # or: npm start
```

Then open <http://localhost:3000>.

| Script                                       | What it does                                  |
| -------------------------------------------- | --------------------------------------------- |
| `npm run dev`                                | Start the dev server with hot reload          |
| `npm run build`                              | Type-check and build for production (`dist/`) |
| `npm run preview`                            | Serve the production build locally            |
| `npm test`                                   | Run the test suite once                       |
| `npm run test:watch`                         | Re-run tests as you edit                      |
| `npm run lint`                               | Lint with ESLint                              |
| `npm run format`                             | Format everything with Prettier               |
| `npm run build:languages -- <ipa-dict/data>` | Rebuild the language files (see below)        |
| `npm run build:ranks -- <FrequencyWords>`    | Rebuild the word-frequency ranks (see below)  |

## Deploying to Vercel

Rhymealysis is a static Vite app plus two small serverless functions: `api/share.ts` stores
shared songs in **Upstash Redis**, and `api/share-page.ts` serves share links (`/s/<id>`) with
Open Graph tags, so Discord and other apps show the song's name and opening lyrics in a preview.

1. **Push the project to GitHub** (commit everything, including `public/lang`).
2. **Import it in Vercel**: [vercel.com/new](https://vercel.com/new) → pick the repository. Vercel
   detects Vite; the defaults (`npm run build`, output `dist`) are right.
3. **Add the database**: in the Vercel project, open **Storage** → **Create Database** → **Upstash
   for Redis** (the free plan is plenty), and connect it to the project for all environments. This
   adds the `KV_REST_API_URL` and `KV_REST_API_TOKEN` environment variables. With the Vercel CLI
   you can do the same with `vercel install upstash`.
4. **Redeploy** (Deployments → ⋯ → Redeploy) so the function picks up the new variables.

That's it: open the site, press **Share**, and the link works for anyone.

Until a database is connected, a deployment's Share button explains that sharing isn't set up
rather than losing links. Locally, `npm run dev` runs the share API with in-memory storage (links
last until you stop the server); to use the real database locally, run `vercel env pull
.env.local`.

### How sharing works

| Request                  | What it does                                          |
| ------------------------ | ----------------------------------------------------- |
| `POST /api/share`        | Saves `{ title, lyrics, language }`, returns `{ id }` |
| `GET /api/share?id=<id>` | Returns the saved song                                |
| `/s/<id>` (page)         | Opens the app, which loads the song into a new tab    |

- Each share is a snapshot stored under a random 10-character ID (`share:<id>` in Redis), so links
  can't be guessed. Sharing an unchanged song again reuses its link.
- Lyrics are limited to 20,000 characters, and each visitor can create 20 links per 10 minutes.
- Anyone with a link can read that song; there are no accounts, and links don't expire.
- If you later want accounts, likes or a public gallery, a relational database (e.g. Neon Postgres,
  also on the Vercel Marketplace) would be the next step.

## How it works

```
lyrics ─▶ tokenise ─▶ look up pronunciation ─▶ extract vowel nuclei ─▶ split spelling ─▶ colour
          (words vs      (dictionary, with          (one per syllable,     (letter chunks that
          punctuation)   lyric-spelling fallbacks)  with stress)           match the syllables)
```

1. **Tokenise** (`src/lib/analyze.ts`) — each line is split into words and the text between them, so
   punctuation and spacing are preserved exactly.
2. **Look up** (`src/lib/lexicon.ts`) — each word is found in its language's word list.
3. **Extract nuclei** (`src/lib/phonology.ts`) — the IPA transcription is read into one vowel per
   syllable, for any language: diphthongs count as one sound, adjacent vowels are kept apart
   (`idea` → `aɪ·i·ə`), long and nasal vowels are their own sounds, syllabic consonants (German
   _Achtel_ → `a·l̩`) count as syllables, and stress marks are attached to the right syllable. The few
   things that differ by language (which vowel pairs are diphthongs, for example) are set in
   `src/lib/languages.ts`.
4. **Split the spelling** (`src/lib/syllabify.ts`) — the written word is cut into one piece per
   syllable. The pronunciation is divided into syllables first (consonants between two vowels are
   shared, the later half starting the next syllable: _ɹɪ·ðəm_), then every way of cutting the
   spelling into that many pieces is scored by how likely each piece is to spell its syllable's
   sounds, using the letter/sound probabilities learned for the language, and the best cut wins:
   _rhy·thm_, _co·ra·zón_, _ap·pa·reil_, _Ge·sell·schaf·ten_. Small nudges keep the cuts where a
   reader expects them: doubled consonants are split (_ac·com_), a syllable doesn't start with a
   silent letter (_fei·ern_, _fall·hau_), and letter groups that spell one sound stay together
   (_ch_, _sch_, _ph_; Spanish _ll_, _rr_). English tries its hand-tuned rules first
   (`src/lib/spelling.ts`) and uses this for the ~2% of words they can't do. Only a word with
   fewer letters than syllables is left whole, coloured by its stressed vowel.
5. **Render** (`src/components/RhymeView.tsx`) — each chunk is coloured using the palette in
   `src/lib/vowels.ts`.

### Languages and their data

The word lists come from [ipa-dict](https://github.com/open-dict-data/ipa-dict), and Russian's,
Polish's, Hindi's, Bengali's, Tamil's and Filipino's from [WikiPron](https://github.com/CUNY-CL/wikipron)
(`rus_cyrl_narrow.tsv`, `pol_latn_broad.tsv`, `hin_deva_broad.tsv`, the Dhaka pronunciation
`ben_beng_dhaka_broad.tsv`, and `tam_taml_broad.tsv`). The build script
turns them into compressed files in `public/lang` (loaded only when a song uses that language), trains
a letter-to-sound model for each one, and records each language's vowel sounds and example words in
`src/data/languages.json`:

```bash
npm run build:languages -- path/to/ipa-dict/data path/to/wikipron  # all languages
npm run build:languages -- path/to/ipa-dict/data de fr_FR          # just these
npm run build:languages -- path/to/ipa-dict/data --vowels-only     # refresh the legends only
```

Each language's word list is looked for in every folder given. WikiPron's lists don't mark stress, so
for Russian it's recovered from vowel reduction: only a stressed syllable keeps a full vowel
(_любовь_ lʲʊˈbofʲ), with a couple of exceptions handled (an unstressed final _е_; ю after й). When a
word has several transcriptions, the standard one is picked (clearest stress, fullest form, most
typical sounds). Polish needs no stress marks, since its stress is almost always on the next-to-last
syllable; its list is tidied instead: rare or old-fashioned symbols become the usual ones (ɨ → ɘ for
_y_, ɫ → w for _ł_), and of several transcriptions the standard one is kept (final _ę_ said "e";
_ą_/_ę_ before _s_, _z_ said with a nasal glide, _cząstek_ t͡ʂɔw̃stɛk).

Hindi, Bengali and Tamil rhyme on a word's last syllable. Their scripts write vowels as signs on
consonants and join consonants into clusters with a virama (्, ্, ்), so syllables are never split before a vowel
sign or after a virama (_ज़िं·द·गी_, _तु·म्हा·रा_). Bengali's list marks glides as non-syllabic vowels
(_ভাই_ bʱai̯); they're read as the consonants y and w, and its vowels' length marks are dropped.
Bengali's list is small (6,500 words), so its words are estimated from their spelling more often.

Filipino (Tagalog) also rhymes on the last syllable (_bahay_ / _buhay_ / _kamay_). Its list writes
the glottal stop, which Tagalog spelling leaves out (_bata_ / _bataʔ_), so it's dropped, and "ng" is
kept together when splitting syllables (_la·ngit_). Diphthongs are written as a vowel and a glide
(_bahay_ bahaj), and the respelling reads them as one sound (BAH-hy).

Chinese (Mandarin, in Simplified or Traditional characters) works differently, because it has no
spaces between words and every character is one syllable:

- **Words** are found with the browser's built-in word splitter (`Intl.Segmenter`, which uses ICU's
  dictionary), or by longest dictionary match where there isn't one. A word's reading comes from the
  dictionary, which settles characters with several readings (_银行_ yínháng, _行走_ xíngzǒu); words
  the dictionary lacks (_中国_) are read from the words and characters inside them.
- **Colours** follow the rhyme groups Chinese lyricists use, the "thirteen tracks" (十三辙) plus 儿,
  each named by its pinyin final: _a_ (花 家 他), _o_ (我 说 歌), _ie_, _i_, _u_, _ai_, _ei_, _ao_,
  _ou_, _an_, _en_, _ang_, _eng_ and _er_. The glide after the initial is ignored, as in Chinese
  rhyming (花 huā rhymes with 他 tā), and so are tones.
- **Readings for single characters**: each character's usual reading is the one it has most often
  inside longer words, with a few everyday ones pinned where the dictionary and its compounds both
  favour a rarer reading (还 hái, 都 dōu, 给 gěi). Characters that only appear inside longer words
  get their reading from those. There's no letter-to-sound model: everything is read from the
  dictionary, character by character if need be.
- **The hover bar** shows pinyin with tone marks (说话 shuōhuà) instead of an English respelling.

ipa-dict covers about 30 languages. Adding another is mostly a matter of adding its entry to
`src/lib/languages.ts` and rebuilding; languages written without spaces (Chinese, Japanese) or
without vowels (Arabic, Persian) would also need word segmentation or other extra work.

### Word frequency

The rhyme builder lists common words first, using word counts from subtitles in Hermit Dave's
[FrequencyWords](https://github.com/hermitdave/FrequencyWords). `public/lang/<code>.rank.txt.gz`
holds each language's 25,000 most common dictionary words, most common first. To rebuild them from
a copy of that repository:

```sh
npm run build:ranks -- path/to/FrequencyWords/content/2018
```

### Words that aren't in the dictionary

`src/lib/g2p.ts` estimates how an unknown word sounds from its spelling, using a model trained on
each language's word list by `scripts/build-languages.ts`:

1. **Align**: work out which letters made which sounds in every dictionary word (_k_ in _knight_
   is silent, _x_ in _box_ is /ks/), using hard expectation–maximisation.
2. **Learn rules**: for each letter, record its most common sound in each context, from 4 letters
   either side down to the letter alone. A rule is kept only if it says something the narrower
   context doesn't (English needs ~98k rules; Spanish, with very regular spelling, under 1k).
3. **Predict**: each letter uses the widest context the model has a rule for, then the word gets
   exactly one primary stress (and a vowel, for spellings like _skrrt_).

Measured on about 2,500 words per language held out of training:

| Language         |   Words | Syllable count right | Last vowel right | Every vowel right |
| ---------------- | ------: | -------------------: | ---------------: | ----------------: |
| English (US)     | 125,927 |                92.8% |            86.4% |             63.9% |
| German           | 696,078 |                96.1% |            97.0% |             88.5% |
| French (France)  | 244,711 |                98.6% |            99.1% |             97.4% |
| French (Québec)  | 244,668 |                97.8% |            98.3% |             95.8% |
| Spanish (Spain)  | 595,896 |               100.0% |           100.0% |            100.0% |
| Spanish (Mexico) | 595,885 |               100.0% |           100.0% |            100.0% |
| Russian          | 417,490 |                99.9% |            92.3% |             70.6% |
| Polish           | 146,081 |                99.6% |            99.6% |             98.9% |
| Hindi            |  30,379 |                91.4% |            99.2% |             90.6% |
| Bengali          |   6,513 |                81.7% |            89.7% |             72.2% |
| Tamil            |  10,095 |                95.1% |            98.9% |             95.1% |
| Filipino         |  25,346 |                98.7% |           100.0% |             98.5% |
| Chinese (Simp.)  |  44,659 |               100.0% |            99.2% |             98.4% |
| Chinese (Trad.)  |  48,083 |               100.0% |            99.2% |             97.8% |

For Chinese, these measure reading a word character by character (what happens to text the
dictionary doesn't have as a word) against the word's listed reading, by rhyme group.

English is by far the hardest: its spelling is irregular and its word list is full of names.

Estimated words take part in colouring and rhyme detection like any other word.

### Rhyme detection

In **Rhymes only** mode, `src/lib/rhymes.ts` decides which syllables are actually rhyming. Each word
gets a _rhyme tail_ — its vowels from the last stressed syllable to the end (_shining_ → `aɪ ɪŋ`,
_elevator_ → `eɪ ɝ`, _corazón_ → `o`) — and a second one from its main stress when that's earlier
(_petty_ → `ɛ i`, though the word list also stresses _ty_ lightly). French word lists don't mark stress, so French rhymes start on
the last syllable. Two different words count as a rhyme when:

| Kind                    | Rule                                                                                           | Example                          |
| ----------------------- | ---------------------------------------------------------------------------------------------- | -------------------------------- |
| Multisyllabic           | the same tail of 2+ syllables, within 4 lines                                                  | grinding / shining               |
| Loose multisyllabic     | same stressed vowel and length, later vowels the same or both weak (ə ɪ i ʊ ɝ), within 2 lines | golden / rolling, money / summer |
| End rhyme               | the same tail, both words ending their lines, within 3 lines                                   | low / own / home                 |
| Near rhyme              | the same tail, same or next line, final consonants of the same kind                            | night / light / like             |
| Close internal rhyme    | same line, ≤5 syllables apart, same vowels, broadly similar consonants after (hard or soft)    | back / cash / stack              |
| Stressed-syllable rhyme | different lengths, same stressed vowel and kind of consonant after it, same or next line       | chasing / race                   |
| Assonance run           | 3+ different words on the same stressed vowel within a line of each other, one ending a line   | grind / night / tight / sight    |

"Same kind" of consonant means identical, both nasal (_line_ / _mind_), both stops (_light_ /
_like_), both fricatives, both liquids, or both open (_me_ / _free_), which keeps stray shared vowels
(_store_ / _walked_ / _along_) out. Matches are then extended backwards across words while the vowels
keep matching, which catches multi-word rhymes (_been grinding_ / _it's shining_, _summer in the city_
/ _dreamer with a vision_). Common function words (_the_, _it_, _my_, _where_…; _le_, _de_…; _el_,
_que_…; _der_, _und_…) only count when they end a line, and repeating a word doesn't count as rhyming.
The windows are in `RHYME_WINDOW` if you want to tune them.

## Project structure

```
src/
├── components/        UI: editor, colour-coded view, word inspector, vowel legend
├── hooks/             Tabs and settings persistence, lazy language loading, share links
├── lib/               Pure, tested analysis logic (no React)
├── data/              languages.json: vowel sounds, examples and model accuracy per language
├── styles/            Global styles and design tokens
├── App.tsx            Layout and state
└── main.tsx           Entry point
public/lang/          Word lists and letter-to-sound models (gzip), one pair per language
api/share.ts          Vercel Function for share links
server/               Share API logic and storage (Upstash Redis, or memory locally)
scripts/
├── build-languages.ts Builds public/lang and src/data/languages.json from ipa-dict
└── build-word-ranks.ts Builds the word-frequency ranks in public/lang
```

## Limitations

- Each language uses one standard accent (General American, Parisian French, and so on); other
  accents rhyme differently.
- Russian stress is inferred from the transcriptions, so a few words (mostly compounds) may have it
  on the wrong syllable.
- Words not in the dictionary get an estimated pronunciation, which is right more often than not but
  not always (hover a word to check).
- Words with several pronunciations (_read_, _live_) always use the most common one.
- Chinese lines often end on a particle (了, 的, 吗) with the real rhyme on the syllable before; the
  particle is coloured like any other syllable. Cantonese isn't supported yet (it rhymes differently).
- Rhyme detection is heuristic: it can't hear delivery, so a rhyme that only works because of how a
  line is performed (stretched vowels, accents) can be missed, and occasional coincidences get through.

## Credits

Pronunciation data from [ipa-dict](https://github.com/open-dict-data/ipa-dict) by dohliam and
contributors, MIT licensed (see `public/lang/LICENSE-ipa-dict.txt`). Russian, Polish, Hindi, Bengali, Tamil and Filipino (Tagalog) pronunciations from
[WikiPron](https://github.com/CUNY-CL/wikipron) (Lee et al., 2020), drawn from
[Wiktionary](https://en.wiktionary.org/) and licensed
[CC BY-SA](https://creativecommons.org/licenses/by-sa/4.0/) (see `public/lang/LICENSE-wikipron.txt`). The US English list is an IPA
rendering of the [CMU Pronouncing Dictionary](http://www.speech.cs.cmu.edu/cgi-bin/cmudict).
Word frequencies from [FrequencyWords](https://github.com/hermitdave/FrequencyWords) by Hermit Dave,
counted from [OpenSubtitles](http://opus.nlpl.eu/OpenSubtitles2018.php) and licensed
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) (see
`public/lang/LICENSE-frequencywords.txt`).
