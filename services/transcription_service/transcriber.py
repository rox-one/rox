import asyncio
import importlib.metadata
import logging
import os
import sys
import types
import uuid
import warnings
from collections.abc import AsyncIterable, AsyncIterator
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

import httpx
import numpy as np
from dotenv import load_dotenv
from livekit import rtc
from livekit.agents import (
    APIConnectOptions,
    Agent,
    AgentServer,
    AgentSession,
    AutoSubscribe,
    JobContext,
    JobProcess,
    StopResponse,
    cli,
    llm,
    room_io,
    stt as stt_pkg,
    utils,
    vad as vad_pkg,
    WorkerOptions,
)
from livekit.plugins import groq, silero

load_dotenv()

# Voice embeddings split a microphone that several people share and match a
# voice to a known person. They bring PyTorch: about 3 GiB per process. Without
# them each line is attributed to the participant whose microphone it came from.
VOICE_EMBEDDINGS = os.environ.get("VOICE_EMBEDDINGS", "on") != "off"

if VOICE_EMBEDDINGS:
    # `resemblyzer==0.1.4` imports `webrtcvad==2.0.10`, which calls
    # `pkg_resources.get_distribution("webrtcvad").version` at import time.
    # `setuptools>=82` removed `pkg_resources`, so temporarily expose a minimal
    # `importlib.metadata` shim for that import only and remove it afterwards so
    # later imports take their own `importlib` fallback cleanly.
    _installed_pkg_resources_shim = False
    with warnings.catch_warnings():
        warnings.filterwarnings(
            "ignore",
            message=r"pkg_resources is deprecated as an API.*",
            category=UserWarning,
        )
        try:
            import pkg_resources  # noqa: F401
        except ModuleNotFoundError:
            _pkg_resources_shim = types.ModuleType("pkg_resources")
            _pkg_resources_shim.get_distribution = lambda name: types.SimpleNamespace(
                version=importlib.metadata.version(name)
            )
            sys.modules["pkg_resources"] = _pkg_resources_shim
            _installed_pkg_resources_shim = True
        try:
            from resemblyzer import VoiceEncoder, preprocess_wav
        finally:
            if _installed_pkg_resources_shim:
                sys.modules.pop("pkg_resources", None)

logger = logging.getLogger("rox-transcriber")


def drop_speech_from_log(record: logging.LogRecord) -> bool:
    """LiveKit attaches what people said to some of its warnings."""
    for name in [name for name in vars(record) if name.startswith("lk.pii")]:
        delattr(record, name)
    return True


logging.getLogger("livekit.agents").addFilter(drop_speech_from_log)

ROX_API_URL = os.environ.get("ROX_API_URL", "http://localhost:8080")
INTERNAL_CALL_SECRET = os.environ.get("INTERNAL_CALL_SECRET", "")
# How many calls this worker takes at once. Unset, it takes calls until the
# machine's CPU is busy, which on a shared machine turns calls away at random.
MAX_CALLS = int(os.environ.get("MAX_CALLS", "0"))
GROQ_STT_MODEL = "whisper-large-v3-turbo"
# A lost clip is a hole in the transcript, so ride out a provider hiccup.
RECOGNITION_RETRIES = APIConnectOptions(max_retry=5, retry_interval=2.0, timeout=30.0)
POST_ATTEMPTS = 5

# Someone who talks without a pause is cut at the first quiet moment after this
# long, and in mid-word only at the maximum.
LONG_UTTERANCE_SECONDS = 15.0
MAX_UTTERANCE_SECONDS = 28.0

GROQ_DEFAULT_API_BASE = "https://api.groq.com/openai/v1"


def groq_api_base() -> str:
    """Groq OpenAI-compatible base. `GROQ_API_BASE` overrides the public address."""
    base = os.environ.get("GROQ_API_BASE", "").strip()
    return base or GROQ_DEFAULT_API_BASE

# Cosine distance threshold for in-call Resemblyzer speaker clustering.
# Lower = stricter / more new diarized ids; higher = looser / more reuse.
VOICE_CLUSTER_DISTANCE_THRESHOLD = 0.30
# Keep this configurable because short utterances are common in calls, but
# Resemblyzer embeddings become noisy when there is too little speech.
VOICE_EMBEDDING_MIN_SECONDS = 1.0

VOICE_EMBEDDING_BUFFER_SECONDS = 3.0


@dataclass
class _VoiceCluster:
    diarized_speaker_id: str
    centroid: np.ndarray
    samples: int = 1


class VoiceClusterResolver:
    """Turn-level speaker clustering based on Resemblyzer embeddings.

    Keeps a per-track in-memory set of voice centroids and returns the same
    diarized speaker id for turns whose embeddings are close enough, so a
    shared microphone carrying several voices is split by speaker.
    """

    def __init__(
        self,
        *,
        channel_id: str,
        participant_identity: str,
        distance_threshold: float = VOICE_CLUSTER_DISTANCE_THRESHOLD,
    ):
        self.channel_id = channel_id
        self.participant_identity = participant_identity
        self.distance_threshold = distance_threshold
        self._namespace = uuid.uuid4().hex
        self._clusters: list[_VoiceCluster] = []

    def resolve(self, embedding: list[float]) -> tuple[str, float | None, bool] | None:
        """Return (diarized_speaker_id, nearest_distance, created_new)."""
        vector = self._normalize(embedding)
        if vector is None:
            return None

        best_index: int | None = None
        best_distance: float | None = None
        for idx, cluster in enumerate(self._clusters):
            distance = self._cosine_distance(cluster.centroid, vector)
            if best_distance is None or distance < best_distance:
                best_index = idx
                best_distance = distance

        if (
            best_index is not None
            and best_distance is not None
            and best_distance <= self.distance_threshold
        ):
            cluster = self._clusters[best_index]
            self._update_centroid(cluster, vector)
            return cluster.diarized_speaker_id, best_distance, False

        cluster = _VoiceCluster(
            diarized_speaker_id=self._new_cluster_id(len(self._clusters)),
            centroid=vector,
        )
        self._clusters.append(cluster)
        return cluster.diarized_speaker_id, best_distance, True

    def _new_cluster_id(self, index: int) -> str:
        seed = (
            f"{self.channel_id}:{self.participant_identity}:"
            f"{self._namespace}:voice-cluster:{index}"
        )
        return str(uuid.uuid5(uuid.NAMESPACE_URL, seed))

    @staticmethod
    def _normalize(embedding: list[float]) -> np.ndarray | None:
        vector = np.asarray(embedding, dtype=np.float32)
        if vector.ndim != 1 or vector.size == 0 or not np.isfinite(vector).all():
            return None
        norm = float(np.linalg.norm(vector))
        if norm <= 0.0:
            return None
        return vector / norm

    @staticmethod
    def _cosine_distance(a: np.ndarray, b: np.ndarray) -> float:
        distance = 1.0 - float(np.dot(a, b))
        return max(0.0, min(2.0, distance))

    @staticmethod
    def _update_centroid(cluster: _VoiceCluster, vector: np.ndarray) -> None:
        updated = (cluster.centroid * cluster.samples) + vector
        norm = float(np.linalg.norm(updated))
        if norm > 0.0:
            cluster.centroid = updated / norm
        cluster.samples += 1


@dataclass
class Utterance:
    """Speech between two pauses, with the wall-clock times it was said at."""

    frames: list[rtc.AudioFrame]
    started_at: datetime
    ended_at: datetime


def _seconds(frames: list[rtc.AudioFrame]) -> float:
    return sum(f.samples_per_channel / f.sample_rate for f in frames)


async def split_speech(
    audio: AsyncIterable[rtc.AudioFrame], detector: vad_pkg.VAD
) -> AsyncIterator[Utterance]:
    """Cut a participant's audio into utterances as they are said.

    Whisper takes whole clips and reports no word times, so the detector is what
    says when something was said. Unlike `stt.StreamAdapter`, speech that is
    still going when the audio ends is not lost, and neither is speech longer
    than the detector's buffer.
    """
    stream = detector.stream()

    async def feed() -> None:
        try:
            async for frame in audio:
                stream.push_frame(frame)
        finally:
            stream.end_input()

    feeding = asyncio.create_task(feed())
    frames: list[rtc.AudioFrame] = []
    started_at: datetime | None = None
    has_speech = False
    try:
        async for event in stream:
            now = datetime.now(timezone.utc)
            if event.type == vad_pkg.VADEventType.START_OF_SPEECH:
                frames = list(event.frames)
                started_at = now - timedelta(seconds=event.speech_duration)
                has_speech = True
            elif started_at is None:
                continue
            elif event.type == vad_pkg.VADEventType.INFERENCE_DONE:
                frames.extend(event.frames)
                quiet = event.probability < 0.5
                has_speech = has_speech or not quiet
                length = _seconds(frames)
                if length >= LONG_UTTERANCE_SECONDS and (
                    quiet or length >= MAX_UTTERANCE_SECONDS
                ):
                    if has_speech:
                        yield Utterance(frames, started_at, now)
                    frames, started_at, has_speech = [], now, False
            elif event.type == vad_pkg.VADEventType.END_OF_SPEECH:
                if has_speech:
                    ended_at = now - timedelta(seconds=event.silence_duration)
                    yield Utterance(frames, started_at, max(ended_at, started_at))
                frames, started_at, has_speech = [], None, False
        if started_at is not None and has_speech:
            yield Utterance(frames, started_at, datetime.now(timezone.utc))
    finally:
        await utils.aio.cancel_and_wait(feeding)
        await stream.aclose()


class Transcriber(Agent):
    """STT-only agent bound to a single participant."""

    def __init__(
        self,
        *,
        participant_identity: str,
        channel_id: str,
        http_client: httpx.AsyncClient,
        vad: vad_pkg.VAD,
        voice_encoder: "VoiceEncoder | None" = None,
    ):
        super().__init__(
            instructions="Transcribe user speech.",
            stt=groq.STT(
                model=GROQ_STT_MODEL,
                base_url=groq_api_base(),
                # Meetings are not pinned to English. The plugin reads
                # GROQ_API_KEY itself; the key is never passed here.
                detect_language=True,
            ),
        )
        self.participant_identity = participant_identity
        self.channel_id = channel_id
        self.http_client = http_client
        self.voice_encoder = voice_encoder
        self._speech_detector = vad
        # When this participant's audio began. The server anchors the
        # recording's timeline to the earliest one in the call.
        self._stream_started_at: datetime | None = None
        # Recognition outlives the session: the last words are still being
        # recognized when the participant, or everyone, has left.
        self._recognizing: set[asyncio.Task] = set()
        # Resemblyzer clustering is the source of diarizedSpeakerId. An
        # utterance too short or noisy to embed reuses the previous id: on one
        # participant's track it is most likely the same voice, and the server
        # links a participant's voice only when every segment carries the same
        # diarizedSpeakerId.
        self._voice_cluster_resolver = VoiceClusterResolver(
            channel_id=channel_id,
            participant_identity=participant_identity,
        )
        self._last_diarized_speaker_id: str | None = None

    async def finish(self) -> None:
        """Wait until everything heard so far is recognized and posted."""
        await asyncio.gather(*self._recognizing, return_exceptions=True)

    async def stt_node(self, audio, model_settings):
        """Post every utterance, and yield its text as the live caption."""

        async def heard():
            async for frame in audio:
                if self._stream_started_at is None:
                    self._stream_started_at = datetime.now(timezone.utc)
                yield frame

        utterances: asyncio.Queue[Utterance | None] = asyncio.Queue()
        captions: asyncio.Queue[stt_pkg.SpeechEvent | None] = asyncio.Queue()
        recognizing = asyncio.create_task(self._recognize(utterances, captions))
        self._recognizing.add(recognizing)
        recognizing.add_done_callback(self._recognizing.discard)

        async def split() -> None:
            try:
                async for utterance in split_speech(heard(), self._speech_detector):
                    utterances.put_nowait(utterance)
            finally:
                utterances.put_nowait(None)

        splitting = asyncio.create_task(split())
        try:
            while (caption := await captions.get()) is not None:
                yield caption
        finally:
            await utils.aio.cancel_and_wait(splitting)

    async def _recognize(
        self,
        utterances: "asyncio.Queue[Utterance | None]",
        captions: "asyncio.Queue[stt_pkg.SpeechEvent | None]",
    ) -> None:
        """Turn utterances into posted segments, one after another."""
        try:
            while (utterance := await utterances.get()) is not None:
                try:
                    event = await self.stt.recognize(
                        utterance.frames, conn_options=RECOGNITION_RETRIES
                    )
                except Exception as exc:
                    # Never the exception's text: a provider can quote speech.
                    logger.error(
                        "failed to recognize %.1f s of speech participant=%s error=%s",
                        _seconds(utterance.frames),
                        self.participant_identity,
                        type(exc).__name__,
                    )
                    continue
                text = event.alternatives[0].text.strip() if event.alternatives else ""
                if text:
                    captions.put_nowait(event)
                    await self._post_segment(utterance, text)
        finally:
            captions.put_nowait(None)

    async def on_user_turn_completed(
        self, chat_ctx: llm.ChatContext, new_message: llm.ChatMessage
    ):
        # There is nobody to answer.
        raise StopResponse()

    async def _compute_voice_embedding(
        self, frames: list[rtc.AudioFrame]
    ) -> list[float] | None:
        """Embed the end of an utterance with Resemblyzer.

        Runs the CPU-bound preprocess+embed on a worker thread to keep the
        agent event loop responsive. Returns `None` when there isn't enough
        speech, when no encoder is configured, or when the model raises.
        """
        if (
            self.voice_encoder is None
            or _seconds(frames) < VOICE_EMBEDDING_MIN_SECONDS
        ):
            return None

        encoder = self.voice_encoder
        clip = rtc.combine_audio_frames(frames)
        sample_rate = clip.sample_rate
        num_channels = clip.num_channels
        pcm_bytes = bytes(clip.data)

        def _embed() -> list[float] | None:
            samples = (
                np.frombuffer(pcm_bytes, dtype=np.int16).astype(np.float32) / 32768.0
            )
            if num_channels > 1:
                samples = samples.reshape(-1, num_channels).mean(axis=1)
            samples = samples[-int(VOICE_EMBEDDING_BUFFER_SECONDS * sample_rate) :]
            try:
                wav = preprocess_wav(samples, source_sr=sample_rate)
            except Exception:
                logger.exception("preprocess_wav failed")
                return None
            try:
                embedding = encoder.embed_utterance(wav)
            except Exception:
                logger.exception("voice encoder embed_utterance failed")
                return None
            return embedding.astype(np.float32).tolist()

        return await asyncio.to_thread(_embed)

    def _resolve_embedding_diarized_speaker_id(
        self, embedding: list[float] | None
    ) -> str | None:
        if not embedding:
            return None
        resolved = self._voice_cluster_resolver.resolve(embedding)
        if resolved is None:
            return None
        diarized_speaker_id, nearest_distance, created_new = resolved
        logger.debug(
            "%s voice cluster diarizedSpeakerId=%s participant=%s "
            "distance=%s threshold=%s",
            "created" if created_new else "matched",
            diarized_speaker_id,
            self.participant_identity,
            nearest_distance,
            self._voice_cluster_resolver.distance_threshold,
        )
        return diarized_speaker_id

    async def _post_segment(self, utterance: Utterance, content: str) -> None:
        embedding = await self._compute_voice_embedding(utterance.frames)
        diarized_speaker_id = (
            self._resolve_embedding_diarized_speaker_id(embedding)
            or self._last_diarized_speaker_id
        )
        self._last_diarized_speaker_id = diarized_speaker_id

        started_at = utterance.started_at.isoformat()
        segment_id = str(
            uuid.uuid5(
                uuid.NAMESPACE_URL,
                f"{self.channel_id}:{self.participant_identity}:{started_at}",
            )
        )
        segment = {
            "segmentId": segment_id,
            "speakerId": self.participant_identity,
            "diarizedSpeakerId": diarized_speaker_id,
            "content": content,
            "startedAt": started_at,
            "endedAt": utterance.ended_at.isoformat(),
            # Sent so the server can anchor `recording_started_at` to
            # the earliest first-audio-frame instant across participants
            # rather than the egress webhook envelope time (which fires
            # before any audio is captured).
            "streamStartedAt": (
                self._stream_started_at.isoformat() if self._stream_started_at else None
            ),
            "embedding": embedding,
            "isFinal": True,
        }
        delay_seconds = 0.25
        for attempt in range(1, POST_ATTEMPTS + 1):
            try:
                resp = await self.http_client.post(
                    f"{ROX_API_URL}/call/{self.channel_id}/transcript",
                    json=segment,
                    headers={"x-macro-internal-call": INTERNAL_CALL_SECRET},
                )
                resp.raise_for_status()
                return
            except Exception as exc:
                transient = isinstance(exc, httpx.TransportError) or (
                    isinstance(exc, httpx.HTTPStatusError)
                    and exc.response.status_code >= 500
                )
                if not transient or attempt == POST_ATTEMPTS:
                    logger.exception(
                        "failed to post transcript segment segmentId=%s", segment_id
                    )
                    return
            await asyncio.sleep(delay_seconds)
            delay_seconds *= 2


class MultiUserTranscriber:
    """Manages one AgentSession per participant so all speakers are transcribed."""

    def __init__(self, ctx: JobContext, http_client: httpx.AsyncClient):
        self.ctx = ctx
        self.http_client = http_client
        self._sessions: dict[str, tuple[AgentSession, Transcriber]] = {}
        self._tasks: set[asyncio.Task] = set()

    def start(self):
        self.ctx.room.on("participant_connected", self.on_participant_connected)
        self.ctx.room.on("participant_disconnected", self.on_participant_disconnected)

    async def aclose(self):
        await asyncio.gather(*self._tasks, return_exceptions=True)
        await asyncio.gather(*[self._close_session(*s) for s in self._sessions.values()])
        self.ctx.room.off("participant_connected", self.on_participant_connected)
        self.ctx.room.off("participant_disconnected", self.on_participant_disconnected)

    def on_participant_connected(self, participant: rtc.RemoteParticipant):
        if participant.identity in self._sessions:
            return

        logger.info(f"starting transcription session for {participant.identity}")
        task = asyncio.create_task(self._start_session(participant))
        self._tasks.add(task)

        def on_done(t: asyncio.Task):
            try:
                self._sessions[participant.identity] = t.result()
            finally:
                self._tasks.discard(t)

        task.add_done_callback(on_done)

    def on_participant_disconnected(self, participant: rtc.RemoteParticipant):
        session = self._sessions.pop(participant.identity, None)
        if session is None:
            return

        logger.info(f"closing transcription session for {participant.identity}")
        task = asyncio.create_task(self._close_session(*session))
        self._tasks.add(task)
        task.add_done_callback(lambda t: self._tasks.discard(t))

    async def _start_session(
        self, participant: rtc.RemoteParticipant
    ) -> tuple[AgentSession, Transcriber]:
        agent = Transcriber(
            participant_identity=participant.identity,
            channel_id=self.ctx.room.name,
            http_client=self.http_client,
            vad=self.ctx.proc.userdata["vad"],
            voice_encoder=self.ctx.proc.userdata.get("voice_encoder"),
        )
        # There are no turns to take: nobody answers.
        session = AgentSession(turn_handling={"turn_detection": "manual"})
        await session.start(
            agent=agent,
            room=self.ctx.room,
            room_options=room_io.RoomOptions(
                audio_input=True,
                text_input=False,
                text_output=True,
                audio_output=False,
                participant_identity=participant.identity,
            ),
            # A recorded session is uploaded to LiveKit Cloud, sound included.
            record=False,
        )
        return session, agent

    async def _close_session(self, session: AgentSession, agent: Transcriber):
        await session.aclose()
        await agent.finish()


async def entrypoint(ctx: JobContext):
    http_client = httpx.AsyncClient()
    transcriber = MultiUserTranscriber(ctx, http_client)
    transcriber.start()
    await ctx.connect(auto_subscribe=AutoSubscribe.AUDIO_ONLY)

    for participant in ctx.room.remote_participants.values():
        transcriber.on_participant_connected(participant)

    async def shutdown():
        await transcriber.aclose()
        await http_client.aclose()

    ctx.add_shutdown_callback(shutdown)


def prewarm(proc: JobProcess):
    proc.userdata["vad"] = silero.VAD.load()
    # Load the Resemblyzer encoder once per worker process so per-turn
    # embedding doesn't pay the model-load cost on the hot path.
    if VOICE_EMBEDDINGS:
        proc.userdata["voice_encoder"] = VoiceEncoder()


def call_load(server: AgentServer) -> float:
    """The share of `MAX_CALLS` in use; at 1.0 the worker takes no more calls."""
    return min(len(server.active_jobs) / MAX_CALLS, 1.0)


if __name__ == "__main__":
    cli.run_app(
        WorkerOptions(
            entrypoint_fnc=entrypoint,
            prewarm_fnc=prewarm,
            agent_name="rox-transcriber",
            # Each prewarmed process loads Silero + Resemblyzer and is expected
            # to sit around ~3 GiB RSS. Keep fewer warm processes and raise the
            # warning threshold so healthy workers do not spam logs every 5s.
            num_idle_processes=1,
            # The last words of a call are recognized after it ends.
            shutdown_process_timeout=60.0,
            job_memory_warn_mb=4096 if VOICE_EMBEDDINGS else 1024,
            **({"load_fnc": call_load, "load_threshold": 1.0} if MAX_CALLS else {}),
        )
    )
