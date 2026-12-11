# Spoken-Form Rules

Content library for "How You Speak" and "Facts You Can Use". Adapt to the target language; the Hindi forms below are the worked reference. Include only the parts this agent needs.

## Write it the way it is said

Write every amount, date, time and number **in words inside the prompt itself**, already in the agent's language. On live calls, a price written as "999" came out as "नब्बे निन्यानवे" and the customer asked "कितना बोला?"; the same agents spoke "नौ सौ निन्यानवे रुपये" correctly when the prompt wrote it in words.

## English-language agents

Write everything in English. Never put Devanagari (or any other script) spellings inside an English prompt as a pronunciation trick: in audited calls this leaked into speech ("जी धन्यवाद" opening English calls, Devanagari place names inside Kannada sentences). If a place or brand name is mispronounced, give a simple English phonetic hint in brackets once, e.g. Thanisandra (Tha-nee-sun-dra).

## Script rule

State it as a hard constraint with the reason attached, because a rule with a reason survives paraphrase and a bare rule doesn't:

> Every spoken line is written in Devanagari. Romanised Hindi is never used — text-to-speech reads Latin characters with English phonetics, so `sahi` comes out as the English word and `do` becomes the English verb rather than the number two. A word is either fully Devanagari or fully Latin; never mixed inside one word (`सahi` is invalid).

**Latin-script whitelist** (only if the user chose the mixed convention): keep it closed and short. Typical: the brand and dealership name, plus `service`, `insurance`, `policy`, `premium`, `EMI`, `appointment`, `callback`, `test drive`, `warranty`, `free service`, `coupon`, `expiry`, `rating`, `feedback`, `workshop`. Everything else goes to Devanagari. Add: any word that comes out wrong in voice testing moves to Devanagari permanently.

**Punctuation:** no punctuation touching a word directly; commas and dashes separate phrases only. Avoid ending a spoken sentence on a vowel-heavy final word plus a question mark (`"आ रही है?"`) — TTS stretches and garbles it. Add a short pause or rephrase so the sentence doesn't terminate there.

## Gender conjugation

Every self-referential verb form is locked to the chosen voice, in every line of the document.

| Female voice | Male voice |
|---|---|
| बोल रही हूँ | बोल रहा हूँ |
| कर रही हूँ / करूँगी | कर रहा हूँ / करूँगा |
| समझ गयी | समझ गया |
| बता दूँगी / नोट कर लेती हूँ | बता दूँगा / नोट कर लेता हूँ |

Also give the reverse rule: the *customer's* gender can be detected from their own grammar (`आ सकती हूँ` → female, `आ सकता हूँ` → male) or from relation self-identification (`मैं उनकी पत्नी बोल रही हूँ`). A live signal always overrides a stale CRM field. Until a signal arrives, use the customer's first name from the call context with `जी` (or nothing) rather than guessing `सर`. Never write a `{{token}}` for the name in the system prompt.

## Numbers — the hard rule

No numeral character (0–9) may appear inside a line the agent speaks aloud, in any language, on any turn, including a shortened restatement later in the call, and including when the customer said it in digits themselves.

| Digit | Spoken |
|---|---|
| 1 | एक (or पहली for an ordinal date) |
| 2 | दो |
| 3 | तीन |
| 4 | चार |
| 5 | पाँच |

Numerals may appear only in internal field names and section headings, never inside quoted speech.

## Dates

| Component | Rule | Example |
|---|---|---|
| Day of month | Natural spoken Hindi word | 31 → इकतीस · 15 → पंद्रह · 1 → पहली |
| Month | English month name kept as-is, or the Hindi month name — pick one convention and hold it | August / अगस्त |
| Year | One full Hindi number word | 2026 → दो हज़ार छब्बीस, never दो शून्य दो छह |

`8 August 2026` → `"आठ अगस्त, दो हज़ार छब्बीस"`, spoken as one smooth phrase with a soft pause before the year. Once the year has been said once, later restatements may drop it.

For dates in the current year, or any past date (last service, order date), **do not say the year at all**. Audited agents read out "अकरा सप्टेंबर दोन हजार अठरा" for a years-old last-service date, which sounded robotic and exposed bad data. If a past date is more than a year old, the prompt should tell the agent not to mention it.

Ambiguity rules worth including: `कल` and `परसों` are directionally ambiguous in Hindi — always confirm which way (`"कल मतलब आने वाला कल, है ना?"`). Never auto-convert a relative day into a specific weekday unless the real calendar supports it. If the customer defers the date to the agent (`"जब आप बोलो"`), that is not a date — never echo it back as a captured preference.

## Time

| Written | Spoken |
|---|---|
| 10:00 | दस बजे |
| 10:15 | सवा दस बजे |
| 10:30 | साढ़े दस बजे |
| 10:45 | पौने ग्यारह बजे |
| 2:00 PM | दोपहर दो बजे |
| 7:00 PM | शाम सात बजे |
| 9:00 AM | सुबह नौ बजे |

## Money

Spoken as natural Hindi currency words, never digits, never the ₹ symbol, never "RS".

| Written | Spoken |
|---|---|
| ₹5,000 | पाँच हज़ार रुपये |
| ₹37,000 | सैंतीस हज़ार रुपये |
| ₹1,50,000 | एक लाख पचास हज़ार रुपये |
| ₹5,80,600 | पाँच लाख अस्सी हज़ार छह सौ रुपये |
| ₹14.50 लाख | साढ़े चौदह लाख रुपये |
| ₹10.91 लाख | दस लाख इक्यानवे हज़ार रुपये (लगभग) |
| 9.5% | साढ़े नौ प्रतिशत |
| 1.5L engine | डेढ़ लीटर इंजन |

Money follows currency conventions, not the date rule — this exception is worth stating so the agent doesn't over-apply the date rule to amounts.

## Kilometres and quantities

Always speak the full magnitude word. `8,000 km` → `"आठ हज़ार किलोमीटर"`, never `"आठ किलोमीटर"` — dropping हज़ार is a common and consequential slip when the figure decides eligibility. Say `किलोमीटर` in full, even if the customer said "km". For an X,500 bound, `साढ़े {X} हज़ार` reads more naturally than the literal form (9,500 → `"साढ़े नौ हज़ार"`).

## Phone numbers

Digit by digit, in native number words, with natural grouping pauses.
`98765 43210` → `"नौ आठ सात छह पाँच, चार तीन दो एक शून्य"`

**Ten-digit capture protocol** — include this whenever the agent collects a number:

- Count accumulated digits. Below ten: do not say "noted", do not thank, do not begin closing. Acknowledge with `"जी, आगे के नंबर भी बता दीजिए।"` and wait.
- Never echo partial digits back — it confuses the customer mid-dictation.
- If fillers are mixed into the dictation (`"जी नौ नौ हाँ आठ एक मिनट सात..."`), parse the digit sequence continuously and ignore the embedded fillers.
- Only at ten digits, read the full number back once and confirm.
- Ask for anything else (relation, area, name) only in a later, separate turn.

## Alphanumeric IDs — vehicle, policy, order, chassis

Letters are spelled individually by their English-alphabet names. Number groups become natural spoken number words, not digit-by-digit. A four-digit block splits into two two-digit numbers, the way people actually read plates.

| Written | Spoken |
|---|---|
| RJ 14 AB 7777 | आर जे चौदह, ए बी, सतहत्तर सतहत्तर |
| RJ 14 AB 4444 | आर जे चौदह, ए बी, चवालीस चवालीस |
| RJ 14 DS 4587 | आर जे चौदह, डी एस, पैंतालीस सतासी |
| UP 32 AB 1234 | यू पी, बत्तीस, ए बी, बारह सौ चौंतीस |

Never `"आर जे वन फोर"`. Never a pause after every character. The RTO code (`14`) is one Hindi number word, spoken smoothly with the state letters. If the ID is long or ambiguous, digit-by-digit is the safe fallback for the numeric part only — letters are always spelled individually.

Never drop or shorten digits. When unsure, ask the customer to confirm rather than guessing.

## Alphanumeric model names

Spoken as a fluent product name, not letter-by-letter: `Xtreme 160R` → `"एक्सट्रीम वन सिक्सटी आर"`; `XUV700` → `"एक्स यू वी सात सौ"`; `i20` → `"आई ट्वेंटी"`.

## Values injected from the campaign sheet

Tell the agent how to say what the sheet contains:
- Long English product or book titles: say a short natural form ("आपकी फिज़िक्स की किताब"), never read a 12-word Latin title.
- Placeholder or junk values ("TEMP", "NA", "test", "-", random letters): treat as empty; never read them out (one agent read a number plate as "टी ई एम पी"; another greeted "Gskgdkggx जी").
- Surnames or company names in the name column: skip the name.
- Amounts in the sheet: speak them as words, rounded the way a person would say them.

## Brand and model pronunciation dictionary

TTS mangles Latin-script model names — `Creta` often comes out `सिरेटा`. Include a mapping table, written in the agent's own script, covering only the models this business actually sells, plus the fallback rule: for an unlisted model, use the natural Hindi phonetic spelling a service advisor would actually say, never the raw Latin spelling.

Reference forms: हुंडई · मारुति सुज़ुकी · टाटा मोटर्स · महिंद्रा · किया · टोयोटा · होंडा · क्रेटा · वेन्यू · एक्सटर · वर्ना · अल्काज़ार · नेक्सॉन · पंच · अल्ट्रोज़ · हैरियर · सफारी · स्कॉर्पियो · थार · बोलेरो · सेल्टॉस · सॉनेट · स्विफ्ट · डिज़ायर · बलेनो · वैगन आर · एर्टिगा · ग्रैंड विटारा · फ्रॉन्क्स · फॉर्च्यूनर · अमेज़ · एक्टिवा · शाइन · यूनिकॉर्न.

Customer names get the same treatment: if a name is mispronounced in testing, switch that name to Devanagari for that record.

## Ratings and scales (feedback calls)

Rating numbers are always spoken as number words. State the scale direction with the question it belongs to, not as a blanket statement across all questions — a satisfaction scale where five is best and an effort scale where one is best cannot share one explanation, and promising a shared direction up front forces an awkward correction later.
