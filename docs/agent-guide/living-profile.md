# Living profile

## Twin — `/app/twin`

What the app has learned about the signed-in person. Only they see it. Open it
from **Twin** in the sidebar (hotkey `4`), from **More** on a phone, or from the
Home widget **What Rox understood about me** (off until added in Home's widget
settings).

Before **Start** nothing is read. The start screen lists what would be read:
tasks, calendar, documents, agents and GitHub are preselected, sent mail and
chat messages are off. The first facts come within about five minutes of
**Start** if `agent_harness_service` runs and the person did something in the
last 30 days; the page asks the server every 30 seconds until then. Later reads
happen once a night, at 4 in the morning in the person's time zone. A busy day,
or the first month, is read in up to three parts, five minutes apart; the last
one makes the predictions. Each part that finds something new is one paid model
call. It goes straight to Groq, whose
terms forbid training on requests, and never through the Rox gateway: this needs
`GROQ_API_KEY`, with `GROQ_API_BASE` unset or Groq's own address. Without an
answer from there the read is skipped and tried again after 30 minutes, 2 hours,
8 hours, then the next night; no other model stands in. The same happens when
the day's share of Groq's limit for profiles is used up.

| Address | Shows |
| --- | --- |
| `/app/twin` | Two contours: what the person did and what was expected, their distance being the wrong guesses of the last 30 days; levels; facts to judge; checks; areas |
| `/app/twin/sign` | Every fact as a line, longer when surer, brighter when seen lately |
| `/app/twin/sources` | Flows from sources to areas, the switches, closed topics, forgotten texts, **Delete the twin** |
| `/app/twin/sources/<source>` | What one source told |
| `/app/twin/area/<area>` | One area: facts, guesses, and questions with **Tell** and **Don’t learn this** |
| `/app/twin/fact/<uuid>` | One fact: what it rests on, its history, **Correct** and **Delete for good** |

- **Right** agrees with a guess, **No** forgets it: it is not concluded again,
  and its text stays under **Forgotten** until **Delete the text**.
- Switching a source off deletes the guesses that rest only on it, after a
  confirmation that counts them. **Delete the twin** deletes everything.
- Personal bots whose own initiative is on use the facts to choose what matters
  in the morning, and nowhere else. **Who uses the twin** in `/app/twin/sources`
  says so; the switch is in the bot's settings.
- A bot whose own initiative is on may ask about something Twin doesn't know, in
  its chat: at most one question a day and three a week. Under the message are
  the answers, **Answer in your own words** and **Don't ask about this**, and a
  note that an answer given there is kept in Twin only. An
  answer becomes a fact here.
- The account button in the sidebar wears the sign once there are facts. Its
  click still opens Settings.

To see a full page without a model, seed the tables `person_profile*` of a local
database, or answer `GET /user/living-profile` and `/user/living-profile/facts`
with made-up data.
