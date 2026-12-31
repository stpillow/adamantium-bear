# The monthly evidence digest

The app's citations (`data/evidence.json`, Batch F) are curated by hand and checked once a month in a Claude Code session on a developer machine. The phone never calls a literature site; this is the only place the searches run. The rules behind every field are PROGRAM-QUESTIONS 191 to 202, and 277 to 279 for the studies and published critiques Progress shows. As of Dec 25: 116 entries, 179 saved searches, 18 gate rationales (every item), one rule with published critiques (the load comparison, 7 entries), 29 seen papers.

## Run it

1. On a developer machine with network access to `www.ebi.ac.uk` and `eutils.ncbi.nlm.nih.gov`, run `npm run evidence`. It re-runs every saved search (newest first), lists the PMIDs that are neither entries nor in `seen`, then checks every entry against its MEDLINE record. `npm run evidence -- --verify` checks the entries only; `--search <id>` runs one saved search; `--json` prints the report for a session to read. It writes nothing.
2. Read the exit code: 0 is clean, 2 means something to act on, 1 means the data didn't parse or the network failed.

## Act on what it prints

3. **Changes and notices first.** A retracted paper comes out of `evidence.json`, and out of any gate rationale that cites it. For an erratum, an expression of concern or a newer version (a Cochrane update), read the notice; if the takeaway or the grade no longer holds, rewrite or drop the entry. Then record it in `data/evidence.notes.json` under `noticesChecked` (entry id, type, reference exactly as printed, date, what it changed in a few words), so it stops counting. A metadata change (title, journal, year, DOI, PMC id, authors) is copied from the fetched record.
4. **New candidates.** For each one worth adding:
   - fetch its record and match authors, title, year, journal and ids exactly; never add, alter or "improve" a citation from memory;
   - write the population in words, and either `sourceGrade` (the source's own GRADE, lower bound of a range) or `assessedAs` with `imprecise`; set `indirect` and write `gradeBasis` in words; the schema refuses a grade the rule disagrees with;
   - write a takeaway of one sentence and at most 40 words in our own words, never abstract text, and mark `read: "abstract-only"` unless the full text was read; a record with no abstract whose text is closed is `read: "title-only"`, and its takeaway says what the title says and that it is the title (the schema refuses one that doesn't);
   - add the relevance note (our words, at most 80) to `evidence.notes.json`;
   - set `phases`, `patterns`, `appRules`, `foundBy` (a saved search), `verifiedOn` and `verifiedAgainst`;
   - add a gate rationale only if the item has none and the citation speaks to it, one sentence that claims nothing beyond its citations' takeaways;
   - a paper that disputes a rule's method goes in that rule's row of `ruleCritiques` as well as carrying the rule in `appRules` (PROGRAM-QUESTIONS 277): the app shows those open, always, with the row's one sentence, so the sentence must still be true of the entries it lists after any change. It says the method is contested and passes no verdict. A paper that supports the method only carries the rule.
   
   Add the ones you looked at and rejected to `seen`, with a note naming the first author and year.
5. Run `npm run evidence -- --verify`, then `npm run check`.
6. Open a PR for Shawn with the report's summary lines. Nothing reaches the app without his review.

## First jobs for the next session

- The research hand-off for Batch F arrived cut off; it was completed on Nov 9 (PROGRAM-QUESTIONS 202): 42 more entries, 85 more searches, and "Why this test" on g1-stance, the four g3 hops, g3-acl-rsi and g3-trust.
- Done Dec 25 (Shawn's Nov 17 decision 3; PROGRAM-QUESTIONS 277 to 279): KOOS, session RPE and the load comparison became topics. 16 of the 17 papers waiting in `seen` were placed (Morton 1990 stays there: it says nothing about the ratio or injury), with 4 more found that day (Hulin 2014, Wang 2020, Dalen-Lorentsen 2021, Nakaoka 2021); 21 searches were saved and 22 papers looked at and left out went into `seen`. Next to add for KOOS: Ingelsrud 2018 (meaningful change after ACL reconstruction).
- The 179 saved searches include broad ones (two with thousands of hits, capped at 200 a search); the first full run will list many candidates, so skim by title and add the rejects to `seen`.
- Four errata are listed and not yet read, so `--verify` exits 2 until they are: Piussi 2024, Diermeier 2020 and Gomes 2023 (found Nov 9), and Frobell 2010 (found Dec 25; N Engl J Med 2010;363(9):893).
- Two entries rest on a title alone (Williams 2017, the letter the smoothing constant is credited to, and Lolli 2019, the mathematical-coupling editorial): read both with full-text access, then rewrite their takeaways and mark them `full-text`.
- Blanch 2016 (PMID 26701923), the paper Gabbett 2016's 0.8 to 1.3 figure is redrawn from, carries a 2019 correction that could not be read; it waits in `seen`.
- Read the JOSPT 2017 knee ligament sprain guideline (PMID 29089004) with full-text access; it is the most direct source for Shawn's injury and sits in `seen` until then.
