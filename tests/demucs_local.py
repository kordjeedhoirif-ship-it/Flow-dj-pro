"""Run from the root with python tests/demucs_local.py in the Demucs venv."""
import sys,threading,urllib.request
from pathlib import Path
from array import array
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import demucs_local as api

with api.ThreadingHTTPServer(('127.0.0.1',8765),api.Handler) as server:
    threading.Thread(target=server.serve_forever,daemon=True).start()
    url='http://'+api.address
    data=array('f',[(i%100-50)*.001 for i in range(44100*2)])
    data[500]=.3
    data[500+44100]=.3
    request=urllib.request.Request(url+'/api/demucs',data.tobytes(),
        {'Origin':url,'Content-Type':'application/octet-stream'})
    with urllib.request.urlopen(request) as response:
        result=array('f',response.read())
        assert len(result)==len(data)*4
        print('Four stereo parts', [max(map(abs,result[i*len(data):(i+1)*len(data)])) for i in range(4)])
        assert any(result)
    server.shutdown()
