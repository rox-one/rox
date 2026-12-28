import asyncio
import logging
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock, PropertyMock, patch, sentinel

import transcriber
from livekit import rtc
from livekit.agents import stt, vad


def make_transcriber(http_client=sentinel.http_client, detector=sentinel.detector):
    with (
        patch.object(transcriber.groq, "STT", return_value=sentinel.stt) as create_stt,
        patch.object(transcriber.Agent, "__init__", return_value=None) as init_agent,
    ):
        agent = transcriber.Transcriber(
            participant_identity="participant-id",
            channel_id="channel-id",
            http_client=http_client,
            vad=detector,
        )
    return agent, create_stt, init_agent


def recording_http_client():
    http_client = MagicMock()
    http_client.post = AsyncMock(return_value=MagicMock())
    return http_client


def posted_segments(http_client):
    return [call.kwargs["json"] for call in http_client.post.call_args_list]


RATE = 16000


def audio(seconds):
    samples = int(seconds * RATE)
    return rtc.AudioFrame(bytes(2 * samples), RATE, 1, samples)


class Clock(datetime):
    """Stands in for the transcriber's `datetime` so tests set "now"."""

    current = datetime(2026, 1, 1, 12, 0, tzinfo=timezone.utc)

    @classmethod
    def now(cls, tz=None):
        return cls.current


class ScriptedDetector:
    """A voice detector that hears what the test says it does.

    A step is ("silence" | "speech", seconds): one event per second, a pause
    ends speech once it has lasted half a second. The clock follows the script.
    """

    def __init__(self, *script):
        self.script = script

    def stream(self):
        return ScriptedStream(self.script)


class ScriptedStream:
    def __init__(self, script):
        self.script = script

    def push_frame(self, frame):
        pass

    def end_input(self):
        pass

    async def aclose(self):
        pass

    async def __aiter__(self):
        kinds = vad.VADEventType
        start = Clock.current
        elapsed = 0.0
        speaking = False

        def event(kind, **fields):
            Clock.current = start + timedelta(seconds=elapsed)
            fields = {"speech_duration": 0.0, "silence_duration": 0.0, **fields}
            return vad.VADEvent(type=kind, samples_index=0, timestamp=elapsed, **fields)

        for what, seconds in self.script:
            for _ in range(int(seconds)):
                elapsed += 1
                loud = what == "speech"
                await asyncio.sleep(0)
                yield event(
                    kinds.INFERENCE_DONE, frames=[audio(1)], probability=float(loud)
                )
                if loud and not speaking:
                    speaking = True
                    yield event(
                        kinds.START_OF_SPEECH, frames=[audio(1)], speech_duration=1.0
                    )
                elif not loud and speaking:
                    speaking = False
                    yield event(
                        kinds.END_OF_SPEECH, frames=[audio(1)], silence_duration=1.0
                    )


def recognizer(*texts):
    """An STT that answers `texts` in order; an exception is raised."""
    answers = [
        text
        if isinstance(text, Exception)
        else stt.SpeechEvent(
            type=stt.SpeechEventType.FINAL_TRANSCRIPT,
            alternatives=[stt.SpeechData(language="ru", text=text)],
        )
        for text in texts
    ]
    return MagicMock(recognize=AsyncMock(side_effect=answers))


async def one_frame():
    yield audio(1)


async def transcribe(agent, speech_to_text):
    """Run a participant's audio through the agent; returns the captions."""
    with patch.object(
        transcriber.Transcriber, "stt", PropertyMock(return_value=speech_to_text)
    ):
        captions = [
            event.alternatives[0].text async for event in agent.stt_node(one_frame(), None)
        ]
        await agent.finish()
    return captions


class TranscriberConfigurationTest(unittest.TestCase):
    def test_transcribes_with_groq_detecting_the_language(self):
        _, create_stt, init_agent = make_transcriber()

        create_stt.assert_called_once()
        _, kwargs = create_stt.call_args
        self.assertEqual(kwargs["model"], transcriber.GROQ_STT_MODEL)
        self.assertTrue(kwargs["detect_language"])
        # A language would turn off detection and code-switching.
        self.assertNotIn("language", kwargs)
        init_agent.assert_called_once_with(
            instructions="Transcribe user speech.",
            stt=sentinel.stt,
        )


class ClockedTest(unittest.TestCase):
    def setUp(self):
        for patcher in (
            patch.object(transcriber, "datetime", Clock),
            patch.object(transcriber.asyncio, "sleep", AsyncMock()),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)
        self.start = Clock.current

    def at(self, seconds):
        return (self.start + timedelta(seconds=seconds)).isoformat()


class SplitSpeechTest(ClockedTest):
    def split(self, *script):
        async def run():
            return [
                (
                    utterance.started_at.isoformat(),
                    utterance.ended_at.isoformat(),
                    sum(frame.duration for frame in utterance.frames),
                )
                async for utterance in transcriber.split_speech(
                    one_frame(), ScriptedDetector(*script)
                )
            ]

        return asyncio.run(run())

    def test_times_are_when_it_was_said_not_when_it_was_recognized(self):
        spoken = self.split(("silence", 10), ("speech", 3), ("silence", 5), ("speech", 2), ("silence", 1))
        self.assertEqual(
            [(start, end) for start, end, _ in spoken],
            [(self.at(10), self.at(13)), (self.at(18), self.at(20))],
        )

    def test_the_last_words_before_leaving_are_kept(self):
        [(start, end, seconds)] = self.split(("silence", 1), ("speech", 4))
        self.assertEqual((start, end, seconds), (self.at(1), self.at(5), 4))

    def test_speech_without_a_pause_is_cut_and_loses_nothing(self):
        spoken = self.split(("speech", 70))
        self.assertEqual(sum(seconds for _, _, seconds in spoken), 70)
        self.assertLessEqual(
            max(seconds for _, _, seconds in spoken), transcriber.MAX_UTTERANCE_SECONDS
        )
        for (_, end, _), (start, _, _) in zip(spoken, spoken[1:]):
            self.assertEqual(end, start)

    def test_silence_is_not_an_utterance(self):
        self.assertEqual(self.split(("silence", 30)), [])


class PostedSegmentsTest(ClockedTest):
    def test_each_utterance_is_posted_with_its_times_and_shown(self):
        http_client = recording_http_client()
        detector = ScriptedDetector(("speech", 2), ("silence", 3), ("speech", 4))
        agent, _, _ = make_transcriber(http_client, detector)

        captions = asyncio.run(transcribe(agent, recognizer(" one ", "two")))

        self.assertEqual([caption.strip() for caption in captions], ["one", "two"])
        first, second = posted_segments(http_client)
        self.assertEqual(first["content"], "one")
        self.assertEqual((first["startedAt"], first["endedAt"]), (self.at(0), self.at(2)))
        self.assertEqual((second["startedAt"], second["endedAt"]), (self.at(5), self.at(9)))
        self.assertNotEqual(first["segmentId"], second["segmentId"])

    def test_a_lost_clip_does_not_end_the_transcript(self):
        http_client = recording_http_client()
        detector = ScriptedDetector(("speech", 1), ("silence", 1), ("speech", 1))
        agent, _, _ = make_transcriber(http_client, detector)

        with self.assertLogs(transcriber.logger, "ERROR") as logs:
            asyncio.run(transcribe(agent, recognizer(RuntimeError("said this"), "two")))

        self.assertEqual([s["content"] for s in posted_segments(http_client)], ["two"])
        self.assertNotIn("said this", "".join(logs.output))

    def test_a_segment_is_sent_again_only_when_the_server_may_recover(self):
        def refused(status):
            request = transcriber.httpx.Request("POST", "http://api")
            return transcriber.httpx.Response(status, request=request)

        for status, attempts in ((503, transcriber.POST_ATTEMPTS), (404, 1)):
            http_client = MagicMock(post=AsyncMock(return_value=refused(status)))
            agent, _, _ = make_transcriber(http_client, ScriptedDetector(("speech", 1)))
            with self.assertLogs(transcriber.logger, "ERROR"):
                asyncio.run(transcribe(agent, recognizer("one")))
            self.assertEqual(http_client.post.await_count, attempts)


class DiarizedSpeakerTest(ClockedTest):
    def test_utterance_too_short_to_embed_keeps_the_previous_speaker(self):
        http_client = recording_http_client()
        detector = ScriptedDetector(("speech", 5), ("silence", 1), ("speech", 1))
        agent, _, _ = make_transcriber(http_client, detector)

        with patch.object(
            agent, "_compute_voice_embedding", AsyncMock(side_effect=[[1.0, 0.0], None])
        ):
            asyncio.run(transcribe(agent, recognizer("first long turn", "yeah")))

        first, second = posted_segments(http_client)
        self.assertIsNotNone(first["diarizedSpeakerId"])
        self.assertEqual(second["diarizedSpeakerId"], first["diarizedSpeakerId"])


class LogTest(unittest.TestCase):
    def test_what_people_said_never_reaches_the_log(self):
        with self.assertLogs("livekit.agents", "WARNING") as logs:
            logging.getLogger("livekit.agents").warning(
                "skipping user input", extra={"lk.pii.user_input": "said this"}
            )
        self.assertFalse([k for k in vars(logs.records[0]) if k.startswith("lk.pii")])


if __name__ == "__main__":
    unittest.main()
