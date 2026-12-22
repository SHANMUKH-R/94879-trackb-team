// The talk, in order. Each slide with a figure has tabs; a tab picks the state of the figure
// and the words beside it, so the speaker decides what is on screen while they talk.

export const SLIDES = [
  {
    id: 'start', label: 'Start', icon: 'play', kind: 'hero',
    title: 'Three green lights that lied'
  },
  {
    id: 'kitchen', label: 'The kitchen', icon: 'receipt', kind: 'scene', scene: 'kitchen',
    title: 'One kitchen, four stations',
    tabs: [
      { id: 'flow', label: 'The whole flow',
        kitchen: 'Orders print, hang on a rail, get read by a prep cook, and reach a chef who decides whether a busy spell is coming.',
        project: 'A small real-time AI system. Recorded market messages go into a queue, a program turns each one into four numbers, and a model turns those numbers into a score.',
        cost: ['Why a kitchen:', 'each of the three challenges is a kitchen that looks fine from the door and is not.'] },
      { id: 'orders', label: 'Orders arrive',
        kitchen: 'A machine prints one slip per order. Orders keep coming whether or not anyone is ready for them.',
        project: 'Market messages: a recorded stream of Bitcoin price updates, replayed at a set pace.',
        chips: ['15,640 messages', 'about 400 a second'] },
      { id: 'rail', label: 'Ticket rail',
        kitchen: 'Slips hang on the rail in the order they arrived and wait there until someone takes them.',
        project: 'The Kafka queue. It holds messages until the next program reads them. How many are waiting is called the lag.',
        chips: ['one queue', 'one partition', 'order is kept'] },
      { id: 'cook', label: 'Prep cook and logbook',
        kitchen: 'The prep cook reads each slip, writes a four-number summary for the chef, and copies it into a logbook.',
        project: 'The featurizer. It turns each message into four features and saves them to a results file that training and monitoring read later.',
        chips: ['4 features per message', 'saved every 25 rows'] },
      { id: 'summary', label: 'The four numbers',
        kitchen: ['An order arrives with raw facts: the last price, what the best buyer offers, what the best seller asks, and how much each of them wants.', 'The prep cook boils that down to four numbers and writes them on a summary slip. The chef only ever reads the slip.'],
        project: 'The featurizer turns each message into four features. Two of them need memory of earlier messages, which is why messages have to be handled in order.',
        terms: [
          ['Price change', 'midprice_returns', 'how far the middle price moved since the previous update'],
          ['Buyer-seller gap', 'spread_normalized', 'best selling price minus best buying price, as a share of the price'],
          ['Buy vs sell pressure', 'order_book_imbalance', 'from −1, all sellers, to +1, all buyers, at the best prices'],
          ['How busy', 'trade_intensity', 'how many updates arrived in the last 60 seconds']
        ] },
      { id: 'chef', label: 'Chef and bell',
        kitchen: 'The chef reads the summary and rings the bell when a busy spell is coming.',
        project: 'The scorer: a small model behind a web service. It returns the chance of a price spike.',
        chips: ['a score from 0 to 1', 'a health page', 'a scoring page'] }
    ]
  },
  {
    id: 'b1', label: 'B1 · Falling behind', icon: 'clock-alert', kind: 'scene', scene: 'b1',
    title: 'B1 · The cook is working, but is he keeping up?',
    tabs: [
      { id: 'early', label: 'What it is',
        kitchen: ['Slips arrive at a steady pace and the prep cook clears them.', 'After every 25 slips he recopies his whole logbook to add 25 lines. The logbook is thin, so that takes no time.'],
        project: 'From an empty results file, the kit’s own test keeps up on all four of our laptops. The backlog we were told to expect does not appear.',
        chips: ['about 400 messages a second', 'one save: 1.4 ms', 'lag: flat'] },
      { id: 'late', label: 'What goes wrong',
        headline: 'Alive is not keeping up',
        kitchen: ['Same cook, same orders, later in the day. The logbook is thick now.', 'He still recopies all of it every 25 slips. He is busy the whole time, and slips pile up on the rail.'],
        project: 'With rows already stored, the featurizer falls behind for as long as messages keep arriving. One lag number is not enough: read the trend.',
        chips: ['1.3 million rows stored', 'lag grows about 205 a second', 'seen on 3 laptops'] },
      { id: 'nolog', label: 'Finding the cause',
        headline: 'Symptom is not cause: every save rewrote the whole file',
        kitchen: 'The pile on the rail is the symptom. To find the cause we took the logbook away and let him work. The rail cleared at once.',
        project: 'With saving switched off, the same loop ran about 40 times faster, so the queue, the parsing and the maths are not the limit. Timed on its own, one save takes longer the more rows are already stored.',
        points: ['Saving off: 40× faster'],
        chips: ['one save at 2 million rows: 365 ms', 'the whole file is rewritten every 25 rows'] },
      { id: 'open', label: 'What we first tried',
        kitchen: ['First we had him stop recopying and simply keep writing, never closing the book.', 'He was fast, and the rail cleared. But the logbook never left his hands, so nobody else could read it until he went home.'],
        project: 'Keep one file open and keep appending to it. Save time stays flat, but the file cannot be read until the program shuts down, and a service that runs all day never shuts down. Training and monitoring read that file.',
        chips: ['save time: flat', 'readable only after shutdown'],
        cost: ['Verdict:', 'not shipped.'] },
      { id: 'fixed', label: 'What we did',
        kitchen: ['Each batch goes on one new loose page. Nothing is recopied, and nothing is held open.', 'The rail clears, and anyone can pick up the finished pages at any time.'],
        points: ['Fix: save only the new rows', 'Cost: merge small files on a schedule'],
        rowsTitle: 'Time to catch up, same workload',
        rows: [['Rohan · 1M rows stored', '75 s', '11 s'], ['Shanmukh · 1.3M rows', '46 s', '2 s'], ['Sravana · 200k rows', '32 s', '2 s']],
        rowsNote: 'Before → with our fix' },
      { id: 'bind', label: 'Binding the pile',
        headline: 'What the fix costs: the pile keeps growing',
        kitchen: ['Loose pages are quick to add, so the pile climbs faster than anyone expected: about 13 new pages every second.', 'So we add a binder. When the pile gets tall, the pages are bound into one volume and shelved, and the pile starts again.'],
        project: 'Each save is now its own small file: over a million a day at this pace. Reading them back is slow and they take far more disk, so they have to be merged into larger files on a schedule.',
        chips: ['about 520 files per run', '18× the disk', 'reads about 20× slower'],
        cost: ['Where this stands:', 'the merge job is our next step. It is recommended, not built yet.'] }
    ]
  },
  {
    id: 'b2', label: 'B2 · Green but broken', icon: 'shield', kind: 'scene', scene: 'b2',
    title: 'B2 · The sign says open, but nobody gets served',
    tabs: [
      { id: 'works', label: 'What it is',
        kitchen: 'The sign on the door is lit. The recipe book is on the shelf the chef was told to use, and dishes go out.',
        project: 'A healthy scorer: the container reports healthy, the health page answers, and a real scoring request returns a score.',
        chips: ['Docker: healthy', 'health page: 200', 'score request: works'] },
      { id: 'broken', label: 'What goes wrong',
        kitchen: ['The chef is told his recipe book is on a shelf that holds no book. He comes to work anyway.', 'The sign only checks that someone is in the kitchen. It stays lit while every customer is turned away.'],
        project: 'One wrong line of configuration: the model path names a file that does not exist. The service starts anyway, and the health check only asks whether the health page answers. A restart reproduces it.',
        chips: ['Docker: healthy', 'health page: 200', 'real score request: fails (503)'] },
      { id: 'honest', label: 'An honest sign',
        kitchen: 'We rewire the sign. It lights only if the chef can cook a test dish. With no recipe book he cannot, so the sign goes dark and says why.',
        project: 'A new readiness page scores a test row through the same code a real request uses. Docker’s health check now asks that page.',
        chips: ['Docker: unhealthy in about 50 s', 'reason shown', 'after a restart: unhealthy again'],
        cost: ['What it costs:', 'about 50 seconds to turn red, and “can score” still does not mean “scores are good”.'] },
      { id: 'repaired', label: 'The repair',
        kitchen: 'The book goes on the right shelf. The test dish works, the sign lights, and dishes go out again.',
        project: 'The repair is the correct model path. Scoring returns with the same answer as before the fault, and the readiness page turns green on its own.',
        chips: ['Docker: healthy', 'readiness: 200', 'score request: works'] }
    ]
  },
  {
    id: 'b3', label: 'B3 · Healthy but wrong?', icon: 'chart-line', kind: 'scene', scene: 'b3',
    title: 'B3 · The kitchen works. Can we still trust the dishes?',
    tabs: [
      { id: 'before', label: 'What it is',
        kitchen: 'Every ticket carries four numbers. One is the spread: the gap between the best price a buyer offers and the best price a seller asks. It is one cent on almost every ticket.',
        project: 'The reference file is our “normal”: 653 rows of the four inputs the model reads. The scorer and the infrastructure are healthy throughout.',
        chips: ['653 rows', 'typical spread: 1 cent'] },
      { id: 'today', label: 'What changed',
        kitchen: ['Overnight every ticket reads four cents. Every one, by exactly the same factor, and nothing else on the ticket moved.', 'Real markets are messier than that. It looks like the supplier changed their units.'],
        project: 'Only the spread changed, by exactly four times on all 653 rows. The monitoring rule needs half the inputs to change before it raises an alarm, so it stayed quiet.',
        chips: ['× 4.000 on 653 of 653', '1 of 4 inputs changed', 'alarm: off'] },
      { id: 'matter', label: 'Did it matter?',
        kitchen: 'We compared the chef’s answers before and after, one by one. Three of 653 changed.',
        project: 'The model’s output barely moved, and we could measure quality because the true outcome is known 20 ticks later. Quality did not drop.',
        chips: ['3 of 653 flags flipped', 'typical score change: 0.004', 'quality unchanged'],
        cost: ['The uncomfortable part:', 'the model was close to guessing before the change as well. That is a separate problem.'] },
      { id: 'respond', label: 'What we do',
        kitchen: 'We do not rewrite the recipes. We call the supplier, keep serving, mark dishes made from odd-looking tickets, and taste-test as we go.',
        project: 'A data incident, not a model incident. Alert the owner of the data feed. Do not retrain. Keep serving with a flag on unusual spreads. Alarm on any single input, and track quality from the delayed labels.',
        cost: ['What it costs:', 'if the wider spread is real, waiting delays our response, and more alarms mean more false ones.'] }
    ]
  },
  {
    id: 'takeaways', label: 'What we take away', icon: 'circle-check', kind: 'lights',
    title: 'A green light on one layer says nothing about the next',
    lights: [
      { name: 'B1 · Keeping up', said: 'The light said: the cook is working.', truth: 'It did not say he was keeping up.',
        todo: 'Ship the small-file save. Merge files on a schedule. Watch the lag trend, not single readings.' },
      { name: 'B2 · Able to score', said: 'The light said: the sign is lit.', truth: 'It did not say the chef could cook.',
        todo: 'Use the readiness page as the health check. Check the model file exists at deploy time.' },
      { name: 'B3 · Still right', said: 'The light said: the chef can cook.', truth: 'It did not say the dishes were still right.',
        todo: 'No retrain. Investigate the data source. Alarm per input, and track quality from delayed labels.' }
    ]
  }
];

export const REFERENCE = [
  {
    id: 'project', label: 'Project', icon: 'folder', kind: 'project', title: 'Project',
    course: [
      ['Course', '94-879 Fundamentals of Operationalizing AI, Carnegie Mellon University'],
      ['Term', 'Fall 2026, Mini 2, Section D2'],
      ['Track', 'B: overcoming technical operationalization challenges'],
      ['Presentation', 'Tuesday December 1, 2026']
    ],
    system: [
      ['Messages', 'Recorded Coinbase BTC-USD ticker updates, replayed'],
      ['Queue', 'Apache Kafka, one topic, one partition'],
      ['Featurizer', 'Python consumer; four features; results saved as Parquet'],
      ['Scorer', 'Logistic regression behind a Flask service, in Docker'],
      ['Monitoring', 'Evidently drift report on reference and current data']
    ],
    method: [
      ['1', 'Show the system works as supplied'],
      ['2', 'Measure the symptom before changing anything'],
      ['3', 'State a cause, and what would prove it wrong'],
      ['4', 'Make one bounded change'],
      ['5', 'Rerun under the same conditions and compare'],
      ['6', 'Name what the change costs']
    ]
  },
  {
    id: 'team', label: 'Team', icon: 'users', kind: 'team', title: 'Team',
    people: ['Samuel McMillan', 'Shanmukh Rachakunta', 'Rohan Suri', 'Sravana Ravella']
  }
];
