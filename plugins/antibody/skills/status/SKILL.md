---
name: status
description: Show how healthy the shared memory is.
disable-model-invocation: true
---

Call `antibody_status` and answer in a few short lines: how many agents and memories, which attacks every agent is immune to, and anything held for a person to decide, with its text.

If the tools are missing, Antibody is still starting: the first start downloads its packages and takes about a minute. Tell the user to ask again then, and to open `/mcp` and choose Reconnect if it is marked as failed. It needs uv (https://docs.astral.sh/uv/).
