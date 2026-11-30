# B1, B2, B3: what was expected, what we did, what happened


Run on one laptop (Apple M4 Pro, macOS 27.2, Python 3.12.14, Docker Desktop 28.3.3) on 2026-11-29. This is ONE member's version (Shanmukh), for the team to compare against the other three. No teammate has reviewed it yet.

Every change against the starter kit is listed in `CHANGES.md` and `CHANGES.patch` (3 kit files changed; the rest is added scripts and saved output).

The system in one line: recorded market messages go into a queue (Kafka), a program called the featurizer turns them into numbers, and a small web service called the scorer turns those numbers into a "volatility spike" score.

---

## B1: Falling Behind

**What is expected.** Messages arrive faster than the system can process them, so a queue of unprocessed messages (the "lag") keeps growing. The assignment wants us to find the one slow step with evidence, make one small change, rerun the same test, and show the lag behaves better. It also wants to know what the change costs.

**What we were meant to do.** Show the system keeps up normally. Replay the instructor's long recording at a stated speed and measure the lag many times, not once. Find the slow step by measuring, not guessing. Say what result would prove our guess wrong. Change one thing. Rerun under the same conditions. Compare.

**What we did.**
1. Diagnosis (Nov 19): the slow step is how the featurizer saves its results. Every 25 rows it opens the whole results file, reads all of it, adds 25 rows, and writes all of it back. Like rewriting an entire notebook every time you add one line. The bigger the file, the slower each save.
2. Wrote down what we expected the fix to do, and what would prove us wrong, before running it.
3. The one change: each save now writes only the 25 new rows as a small new file in a folder. Old rows are never touched again.
4. Timed a single save, old way against new way, at four file sizes.
5. Ran the full pipeline 14 times (12 usable, 2 spoiled by a measuring-script crash), old code and new code taking turns, in three situations.
6. Checked the output is still correct and that the training and drift scripts still read it.

**What happened.**

| Situation | Kit code | Our code |
|---|---|---|
| One save, 1.3 million rows already stored | 153 ms | 0.55 ms |
| One save, empty file | 1.4 ms | 0.53 ms |
| Full run, 1.3 million rows already stored, about 400 messages/s arriving (2 runs each) | Falls behind by about 205 messages every second. Queue peaks near 8,850. Needs 46 s to catch up afterwards. Program at 97% CPU | Keeps up. Queue stays under 1,950 and does not grow. Caught up within 2 s. Program at 9% CPU |
| Full run, clean start as the kit documents it (3 runs each) | Keeps up. 16% CPU | Keeps up. 9% CPU |
| Everything sent at once, clean start (1 run each) | About 8,500 rows/s, slowing down as the file grows | About 31,000 rows/s, not slowing down |

Every number we predicted beforehand came true, so our explanation of the slow step survived the test. The output is identical to the kit's, row for row.

A queue of up to about 1,900 shows even when the system keeps up. That is not backlog: the system only reports its progress every 5 seconds, so the number is always a few seconds stale.

**The catch (tradeoffs to say out loud).**
- **The big one: on this Mac the kit's own test never falls behind.** Starting clean, the whole recording is too small to slow the old code down. We only see the problem when a large results file already exists, which stands in for "the featurizer has been running for a long time". That starting point is our choice. The instructor has not answered whether it is acceptable.
- The fix creates many tiny files: 522 files for 13,050 rows, 18 times more disk space, and reading them back is about 20 times slower (42 ms against 2 ms). Someone has to merge them now and then. We have not built that.
- The results are now a folder, not a single file. Two of our own scripts broke on that and had to be adjusted.
- Adding more Kafka consumers would not have helped: there is one stream, the features depend on the previous message, and the slow step was the disk write.

**Things that went wrong today (keep these, they are honest).**
- Our lag-measuring script crashed in two runs because of the new folder layout. The pipeline itself finished fine. We fixed the script, marked those two runs INVALID and repeated them.
- The last four clean runs received about 347 messages/s instead of 399, for a reason we did not investigate. We compare runs only against runs at the same speed.

Evidence: `evidence/b1/fix-2026-11-29/` (start with `SUMMARY.md`, then `03-before-after-table.txt`).

---

## B2: Green but Broken

**What is expected.** A service can report "I am healthy" while being useless. The assignment wants us to find the real reason the scorer cannot answer, fix it, and then make the health signal honest so the same problem cannot hide again.

**What we were meant to do.** Show scoring works normally. Switch on the instructor's broken setup. Look at the container status, the health answer, a real scoring request, the logs and the settings before changing anything. Fix it. Make the health check stricter. Prove both the fix and the stricter check.

**What we did.**
1. Diagnosis (Nov 19): the broken setup tells the scorer to load its model from a file name that does not exist (`model-b2-missing.pkl`; only `model.pkl` is there). The scorer notices, prints a warning, and starts anyway. Its health page says "ok" no matter what, and Docker's check only asks "does the health page answer?".
2. Repair: deploy with the correct file name (the base settings). A restart does not help, because the wrong file name is still wrong after a restart.
3. Hardening (today): added a second page, `/ready`. It says yes only if the model loaded and one test score worked at startup. Otherwise it says no and gives the reason. Docker's check now asks `/ready` instead of `/health`.
4. Tested all four combinations: old code and new code, each with the normal and the broken settings.

**What happened.**

| | Normal settings | Instructor's broken settings |
|---|---|---|
| Kit code | Docker: healthy. `/health` 200. Real score request works (0.163) | Docker: **healthy**. `/health` 200. Real score request **fails** (503, "model not loaded"). This is the false green |
| Our code | Docker: healthy within 5 s. `/ready` 200. Real score request works (same 0.163) | Docker: **unhealthy** after 55 s (5 failed checks in a row). `/ready` 503 and names the missing file. Real score request fails (503) |

So the fix restores scoring, and the same fault now shows as red instead of green.

**The catch (tradeoffs to say out loud).**
- It takes about 55 seconds to turn red (a check every 10 s, 5 failures needed). Faster detection means more false alarms on a slow start.
- Docker Compose only shows "unhealthy". It does not restart or reroute by itself. A person or an orchestrator still has to act.
- `/ready` proves the scorer can produce a number. It does not prove the number is any good. That is B3.
- `/health` still says "ok" when the model is missing. That is on purpose (it means "the program is running"), but someone who only watches `/health` would still be fooled.
- The test score runs once at startup, so the check itself costs almost nothing. The price: a problem that appears later is not caught by it.

**Team decision still open.** We kept `/health` as "is it running" and added `/ready` as "can it score". The simpler alternative is to make `/health` itself fail when the model is missing (one file changed instead of two). Pick one and be able to say why.

Evidence: `evidence/b2/fix-2026-11-29/` (four files, one per box in the table), plus `evidence/b2/b2_symptom_and_diagnosis.txt` from Nov 19.

---

## B3: Healthy but Wrong?

**What is expected.** Everything looks healthy, but the data coming in today looks different from the data the system was set up on. The assignment wants a decision: what does that difference mean, and what should we do? It warns against jumping to "retrain the model".

**What we were meant to do.** Treat the reference file as "normal". Run the supplied drift report against the current file. Say which inputs changed and what that means in market terms. Keep "the inputs changed" separate from "the model got worse". Choose a response and name its risk. A code change is not required.

**What we did.**
1. Ran the supplied drift report (Nov 19).
2. Today, compared the two files row by row (they cover the same 653 moments in time).
3. Measured how far the change moves the model's scores, row by row.
4. Checked whether quality can be measured at all, using the kit's own rule for what counts as a "spike" (it only needs price movement over the next 20 ticks, which both files contain).
5. Checked whether the supplied monitoring rule would have raised an alarm.

**What happened.**

| Question | Answer from the data |
|---|---|
| What changed? | Only one input: the bid-ask spread. It is exactly 4 times larger on all 653 rows (about 1 cent became about 4 cents). Price, returns, order-book balance, trading activity and timestamps are identical |
| What does it mean in market terms? | A wider spread normally means thinner liquidity and higher trading cost. But a real market does not move every single row by exactly the same factor while prices and the order book stay the same. That pattern looks like a change in the data feed or in how the number is calculated |
| Did the dashboard raise an alarm? | No. Its rule says "drift" only when half the inputs change. One of four changed (25%), so it stays quiet, even though the spread is the input the model leans on most (weight −0.95) |
| Did the scores move? | Barely for most rows (typical change −0.004). 6 of 653 rows moved by more than 0.05, and 3 rows flipped from "spike" to "no spike". The big moves are on rows where the spread was already wide (one went from 0.63 to 0.18) |
| Did quality drop? | Not measurably. Using the kit's own spike rule, the quality score (PR-AUC) is 0.119 before and 0.119 after on all rows, and 0.092 before and 0.091 after on rows the model never trained on |
| The uncomfortable part | Random guessing scores about 0.10 on this measure. So the model was already no better than guessing on rows it had not seen, before any drift. There was no quality to lose |
| But training reported 0.25? | We reproduced that 0.2549 exactly. It comes from an 80-row test slice in which 18 rows are spikes, so guessing scores about 0.23 there. The 0.25 was never far above guessing. Retraining on 13,050 rows gives 0.109 against a simple baseline of 0.092 |

**Response we recommend (team to confirm).**
1. Do not retrain because of this drift. If the cause is a feed or unit change, retraining would bake the mistake in.
2. Change the alarm rule: alert when any single model input drifts, not only when half of them do.
3. Investigate where the spread number comes from before anything else.
4. Keep serving, but treat spike flags on wide-spread rows with caution until step 3 is answered.
5. Track quality continuously: the kit's spike label for a row is known 20 ticks later, so PR-AUC on recent data can be computed within seconds.
6. Separately from drift: this model (fitted on 240 rows) shows no skill on unseen rows. It needs more training data and a proper validation before anyone relies on it. That is a quality problem, not a drift problem.

**The catch.**
- Alerting on any single input means more alarms, some of them false.
- Continuing to serve during the investigation accepts a few wrong flags on wide-spread rows.
- The cut-off for what counts as a spike depends on which rows you compute it from (first 400 rows or all 653). The conclusion is the same either way, but the exact numbers differ.
- The quality check uses the kit's own definition of a spike on 653 rows from one 5-minute recording. It can say "no large drop seen here". It cannot promise production quality.

Evidence: `evidence/b3/b3_summary.txt` (Nov 19), `evidence/b3/b3_response_evidence.txt` (today), `reports/drift_report.html`.

---

## What is still open after today

| Item | Who has to do it |
|---|---|
| Read the evidence files and be able to explain each result without notes | Every team member (any of us can be asked about any challenge) |
| Compare this version with the other three and pick the best per challenge | Team |
| Ask the instructor whether the "large existing file" starting point for B1 is acceptable | Whoever is in class or office hours first |
| B2: keep `/ready` as a separate page, or make `/health` itself fail? | Team decision |
| B3: confirm the recommended response, especially "the model is at guessing level" | Team decision |
| Slides (8 minutes) and the 6-page memo | Not started |

Three check questions to test yourself before the team call:
1. B1: why would adding a second Kafka consumer not have fixed the backlog?
2. B2: why does restarting the broken scorer not help, and why did we not make `/health` itself fail?
3. B3: the quality score did not drop after the drift. Why is that not good news?
