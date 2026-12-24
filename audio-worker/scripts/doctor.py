import json
from ten_audio.runtime import diagnostics

if __name__=="__main__":
    print(json.dumps(diagnostics(),indent=2))
