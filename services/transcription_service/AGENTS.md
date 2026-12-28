# transcription

The call transcription agent: a Python LiveKit agent, `rox-transcriber`, that
joins a call's room, transcribes each participant and posts segments to cloud
storage. LiveKit Cloud builds it from the `Dockerfile`. Dispatching it and
storing transcripts is `crates/comms/call`. Check: `python -m unittest` here, after
`pip install -r requirements.txt` (PR CI: `code_check_transcription.yml`).

## Deploys

- Dev deploys on each push to `main` that changes this directory, prod on each
  published release (after cloud storage), both through `lk agent deploy` with
  a pinned CLI and the `cloud-storage-service` Doppler config's `LIVEKIT_*`
  credentials. Never deploy by hand without explicit permission.
- Every release rebuilds prod, and `requirements.txt` leaves most dependencies
  unpinned, so a release can ship newer ones than dev ran. Pin one that breaks.
- The agent's runtime env (`ROX_API_URL`, `INTERNAL_CALL_SECRET`) lives in
  LiveKit Cloud secrets (`lk agent secrets`), not Doppler; deploys leave it.

## Self-hosting

Any machine that reaches LiveKit, the document storage service and Groq can run
it as one container; no port has to be open. Without a running agent calls
still work, and their transcripts stay empty with no error anywhere.

- Build with `--build-arg VOICE_EMBEDDINGS=off`: about 700 MB instead of
  several GB with PyTorch, and under 1 GB of memory. A microphone several
  people share is then one speaker. This image installs only the versions
  locked in `requirements-light.txt`.
- Env: `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `GROQ_API_KEY`,
  `ROX_API_URL` (the document storage service), `INTERNAL_CALL_SECRET` (the same
  as that service's), and `MAX_CALLS`, without which a busy CPU turns calls away.
- That service needs `LIVEKIT_TRANSCRIPTION_AGENT_NAME=rox-transcriber`.
- `GET :8081/` answers 200 while the agent is connected to LiveKit.

## Gotchas

- Whisper returns no word times: a line's times come from the voice detector
  in `split_speech`. Text also goes to the room as `lk.transcription` streams.
- Never log what people said. LiveKit puts it in `lk.pii*` log fields, which
  `drop_speech_from_log` removes.

- `lk` reads `livekit.toml`, which deploys copy from the environment's file; it
  refuses credentials for any other project.
- The workflows are generated: change `deploy_transcription_agent.rs` in
  `xtask_workflows` (`LK_VERSION`, `LK_SHA256`), then `just x workflows`.
