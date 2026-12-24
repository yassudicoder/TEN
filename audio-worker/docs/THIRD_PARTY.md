# Third-party notices and production gates

- VoxCPM code: https://github.com/OpenBMB/VoxCPM (Apache-2.0).
- VoxCPM2 model card: https://huggingface.co/openbmb/VoxCPM2 (Apache-2.0 on the upstream card); evaluate selected revision, required components, dependency licenses and output terms before production use.
- This prototype integrates the upstream package through its Python API and does not bundle the VoiceStudio app, models, weights or third-party recordings.
- PyTorch, torchaudio, torchcodec, FastAPI, Uvicorn, NumPy, HTTPX and FFmpeg keep their own terms. FFmpeg's exact build options affect its license obligations. Review redistribution obligations before bundling executables.
- Generated synthetic references have no third-party recording supplied by this project; human voice use requires informed consent and appropriate rights. Do not impersonate real people.
- TEN project ownership/licensing must be decided by its owner; no open-source license is assumed for user-created TEN code here.

The model is free for permitted local use; electricity, infrastructure and optional hosting are not free. No paid inference API is required.
