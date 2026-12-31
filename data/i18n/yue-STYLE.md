# Written Cantonese on the site: the style sheet

The Cantonese pages (`docs/yue/`, `lang="yue-Hant"`, 廣東話 in the language menu) are written Hong Kong Cantonese,
粵語白話文, in traditional characters. They sit beside the standard written Chinese pages (繁 and 简), which stay as
they are: English, Mandarin and Cantonese, the site's three languages.

`data/i18n/yue.json` holds the translations, keyed by the same English as `zh-Hant.json`. A value of `"=zh-Hant"` says
"the same as the 繁 page", chosen on purpose for that key; there is no silent fallback, and `just i18n-check` names every
key that has neither. Its `"data"` section translates `data/set.json`'s `*_zh` fields, keyed by the same paths as
`data/i18n/data-lock.json`.

## Who is speaking

The same person as on the English pages (VOICE.md): someone who made the set and loves it, across the table from you,
telling you the good parts. In Cantonese that person talks the way a thoughtful Hong Kong player writes a post or a
printed club handout: warm, plain and exact. It is not a gloss of the 繁 text with 嘅 swapped in, and it is not slang.

- **Speech grammar, written tidily.** Use the grammar of speech wherever speech has it: 係, 唔, 冇, 喺, 咗, 緊, 住,
  埋, 晒, 嘅, 啲, 嘢, 佢, 呢, 嗰, 邊, 點, 咩, 畀, 嚟, 睇. Don't mix in the written forms they replace (是, 不, 沒有,
  在, 了, 的, 這, 那, 他, 給, 來, 看) outside fixed words and quotations.
- **Particles where a speaker would use them, and only there.** Prose can end a sentence with 㗎, 嘅, 喎, 啦 or 囉
  now and then, when the sentence leans on it (炮要隔住一隻棋先食得嘅). Labels, buttons, statuses, headings and the
  Play page's sentences take none.
- **No 潮語, no English mixed in** beyond what the 繁 page already keeps (product names, file names, licenses).
- **You is 你**, never 您. The computer, a piece and the set are 佢 when a pronoun is needed.
- **Labels stay terse,** as on the 繁 page; many are the same words and carry the marker.

## Characters

| Use | For | Not |
|---|---|---|
| 係 / 唔係 | is / is not | 是 / 不是 (kept in fixed words: 於是, 但是 → 但係) |
| 嘅 | possessive, the nominalizer | 的 (kept in fixed words: 目的, 的確) |
| 咗 | a finished action | 了 after a verb (了 kept in 了解, 為了) |
| 唔 | not | 不 (kept in fixed words and terms: 不可, 不錯 → 唔錯 in speech) |
| 冇 | not have, did not | 沒 / 沒有 / 無 (無 kept in fixed words: 無論, 無路可走 → 冇路可走 in prose) |
| 喺 | at, in | 在 |
| 嚟 | come | 黎, 來 (來 kept in 原來, 將來, 出來 → 出嚟) |
| 畀 | give; the passive "by" | 俾, 給, 被 (被 kept in fixed terms) |
| 噉 | in this way, so (manner): 噉樣, 噉就 | 咁 for manner |
| 咁 | so, this much (degree): 咁多, 咁快 | |
| 吓 | the tentative "a bit": 試吓, 睇吓 | 下 |
| 㩒 | tap, press (the screen, a button) | 點按 |
| 返 | back, again after a verb: 食返, 走返 | 翻 for "back" |
| 翻 / 反轉 | turn over: 反轉個棋盤 | |
| 揀 | choose | 選擇 (kept in labels where the 繁 has 選擇 and Cantonese says the same) |
| 拎 | lift, pick up (a piece) | 拿 |
| 擺 | set out (the pieces), place | |
| 諗 | think: 電腦諗緊 | 想 for "think it over" |
| 着 | wear, the particle (rare: 跟住 replaces 跟着) | 著 |

The repo's rules hold: «…» keeps a fixed traditional form (and is dropped when shown), 俥 and 傌 are kept, and the
particle is 着, never 著. A character every Cantonese page uses must be in LXGW WenKai TC (`ref/fonts`); 喐 isn't, so
"move" is 郁.

## The game's words

Cantonese players' words, from the table talk the board prints (`ref/sayings-and-talk.md`) and the dictionaries it
cites. Where Cantonese has no word of its own the 繁 term stays.

| English | 繁 page | Cantonese page | Notes |
|---|---|---|---|
| play chess | 下棋 | 捉棋 | WHK 捉棋. The Play page is 捉棋 in the bar, and its title's Cantonese line. |
| make a move, move (v.) | 走 | 行 | 輪到你行, 行一步, 紅方先行. 走 in Cantonese is to run off. |
| a move (n.) | 一步棋 | 一步 | 呢步, 上一步, 較好嗰步 |
| capture | 吃子, 吃掉 | 食, 食咗 | WHK: 一開始就食咗我幾隻棋. Taken: 畀人食咗. For nothing: 白白食咗. |
| piece | 棋子, 枚 | 棋, 棋子; 隻 | 一隻棋, 每隻棋, 你隻車. 棋子 where it is the noun alone. |
| check | 將軍 | 將軍 | the same word; 將 as the verb in prose (將電腦軍) |
| checkmate | 將死 | 將死 | its everyday Cantonese word is unconfirmed, so the dictionary word stays |
| draw (the result) | 和棋 | 打和 | in sentences: 打和. The result's mark stays 和棋 (a dictionary word with its readings). |
| take back | 悔棋 | 悔棋 | |
| resign | 認輸 | 認輸 | |
| stalemate, perpetual check, face-off | 困斃, 長將, 照面 | the same | the rules' terms |
| trade | 兌子 | 兌子, 換 | |
| lose material, come out behind | 虧 | 蝕 | 你呢步大約蝕咗 1 分 |
| come out ahead | 多得 | 賺 | 大約賺 {n} 分 |
| the horse's leg | 馬腿 | 馬腳 | Cantonese says 腳 for a leg. Not a tactic name (none passed two dictionaries); flagged for the native reader. |
| the elephant's eye | 象眼 | 象眼 | |
| the elephant moves | 象走田 | 象飛田 (prose) | the mark 馬走日，象走田 and the glossary's 馬走「日」字, 象走「田」字 are quoted and stay as written |
| file, rank | 路, 橫線 | 路, 橫線 | 第五路; 紅方數法嘅第二路 |
| the general | 主帥 | 主帥 | |
| hint, advisor (Play's), review, score sheet | 提示, 提點, 復盤, 棋譜 | the same | |
| best, good, inaccuracy, mistake, blunder | 最佳, 不錯, 不夠準確, 失誤, 嚴重失誤 | 最好, 唔錯, 唔夠準, 失誤, 大錯 | |
| answer the check | 應將 | 應將 | one word throughout (not 解將) |
| no way out | 無路可走 | 冇路可走 | |
| Mandarin, Cantonese | 普通話, 粵語 | 普通話, 廣東話 | 粵語 stays where it names the term card (粵語 in the glossary) or a source |
| Jyutping, pinyin | 粵拼, 拼音 | the same | |
| loading, thinking (statuses) | 正在載入, 正在思考 | 載入緊, 諗緊 | |
| didn't load | 未能載入 | 載入唔到 | |
| try | 請…再試 | 試吓 | |

## What stays as the 繁 page has it

The marker `"=zh-Hant"` is for a key whose right Cantonese is the 繁 text itself:
- **Names:** Bambu Lab's lines and colors (`data/bambu-pla.json`, Bambu's own names, so the Cantonese pages show
  `zh_hant` as the 繁 pages do), the studio's themes (`name_zh` in `data/studio.json`: names, like a book's title), the
  openings (當頭炮, 屏風馬, 仙人指路, 飛象局), people, publishers, dictionaries and their works, file names.
- **Dictionary words and marks:** every reading stack's characters, the table talk, the result marks (將死, 困斃,
  長將, 和棋), the rules' terms.
- **Labels Cantonese writes the same way:** 棋盤, 設計, 製作, 提示, 悔棋, 九宮, 0.2 毫米, 約 2.5 小時, and so on.
- **Quotations:** every saying, «…» form and title, as written.

## Readings on the Cantonese pages

- **Jyutping leads.** In every reading stack the Jyutping stands above the character and the pinyin below it, the
  mirror of the other pages. Each reading keeps its own color (pinyin bronze, Jyutping the quieter one), so a reader who
  switches languages always knows which is which. A reading written inline is Jyutping first: `zoeng1 / jiāng`,
  `zoeng6 kei4 · xiàng qí`. Wherever the two languages each have a line (the site's lines, CLAUDE.md "Mandarin and
  Cantonese, a line each": a term card, a character card, Learn's table talk, Table talk's and Play's heads, where
  捉棋 and 下棋 pair), Cantonese's line comes first, with its Hear button on a card. The table talk card is printed
  paper in three languages, the same from every page: its columns keep their order.
- `src/i18n.py` does this, not the scripts or site.css: it gives the Cantonese pages `data-readings="jyutping pinyin"`
  on `<html>` and a small stylesheet that orders each stack's readings, and puts a head's Cantonese line first. The scripts read the same attribute for inline
  readings (the Learn page's move, the term card's rows).
- **Hearing a word:** a "Hear it" control reads `document.documentElement.dataset.readings` (absent means
  `"pinyin jyutping"`) and offers the languages in that order: Cantonese first on these pages.
- Sentences that say where the readings sit say what is true on the Cantonese pages (the glossary's 普通話 and 粵語
  entries): Jyutping above, pinyin below.

## Sentences with placeholders

The Play page builds sentences around `{piece}`, `{pos}`, `{n}`, `{move}` and the rest. Every placeholder is kept, and
the grammar around it must hold for any value: `{pos}` is a point (第五路、第三條橫線), `{piece}` a piece's name
(紅俥), `{n}` a number, set off by spaces as on the 繁 page (`{n} 步`). Possession is `{pos}嘅{piece}`; "your" is
`你嘅{piece}` or `你喺{pos}嘅{piece}`.

## Proof

`just i18n-check` fails on a key with no Cantonese and no marker, and names it; the data lock holds each field's
Cantonese to its English, as it holds the 繁. `yue-REVIEW.md` (made for the native reader) lists every string as
English | 繁 | 粵, page by page, with the lines least sure flagged.
