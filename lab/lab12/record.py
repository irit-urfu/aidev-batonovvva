"""Record a command, exit code and elapsed time without local paths/cookies."""

import json
import re
import subprocess
import sys
import time
from datetime import UTC, datetime
from pathlib import Path

name, *command = sys.argv[1:]
started = datetime.now(UTC).isoformat()
start = time.monotonic()
result = subprocess.run(command, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
output = result.stdout.replace(str(Path.cwd()), "<REPOSITORY>").replace(str(Path.home()), "<USER_HOME>")
output = re.sub(r"session=[A-Za-z0-9_-]+", "session=<REDACTED>", output)
record = {
    "command": command,
    "cwd": ".",
    "started_at_utc": started,
    "elapsed_seconds": time.monotonic() - start,
    "exit_code": result.returncode,
    "output": output,
}
destination = Path(__file__).parent / "evidence" / f"{name}.json"
destination.parent.mkdir(exist_ok=True)
destination.write_text(json.dumps(record, ensure_ascii=False, indent=2) + "\n")
print(output)
print(f"exit_code={result.returncode}; elapsed_seconds={record['elapsed_seconds']:.6f}")
raise SystemExit(result.returncode)
