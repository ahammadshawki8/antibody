"""What Claude Desktop runs: the Antibody server and the way to it, in one process."""

import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1]))
# A setting left empty arrives as an empty text, or as its own untouched placeholder.
for k, v in list(os.environ.items()):
    if k.startswith("MEKO_") and (not v.strip() or v.startswith("${")):
        del os.environ[k]

from meko_immune.cli import main  # noqa: E402

if __name__ == "__main__":
    sys.argv = ["antibody", "desktop"]
    main()
