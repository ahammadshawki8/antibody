"""What Claude Desktop runs: the Antibody server and the way to it, in one process."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1]))

from meko_immune.cli import main  # noqa: E402

if __name__ == "__main__":
    sys.argv = ["antibody", "desktop"]
    main()
