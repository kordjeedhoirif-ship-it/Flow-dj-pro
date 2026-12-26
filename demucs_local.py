"""Private Flow DJ server. Only serves the web directory on loopback."""
import sys, threading, webbrowser
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer

address='127.0.0.1:8765'
lock=threading.Lock()
model=None

def separate(payload):
    global model
    import torch
    from demucs.pretrained import get_model
    from demucs.apply import apply_model
    if model is None:
        candidate=get_model('htdemucs').eval()
        assert candidate.samplerate==44100 and candidate.audio_channels==2
        model=candidate
    mix=torch.frombuffer(payload,dtype=torch.float32).reshape(2,-1)
    if not torch.isfinite(mix).all():raise ValueError('Invalid PCM')
    mono=mix.mean(0)
    mean=mono.mean()
    scale=mono.std().clamp(min=1e-7)
    if mono.std()<1e-6:return [torch.zeros_like(mix).numpy() for _ in range(3)]+[mix.numpy()]
    with torch.inference_mode():
        out=apply_model(model,((mix-mean)/scale)[None],device='cpu',shifts=1,
                        split=True,overlap=.25,progress=True)[0]
        out.mul_(scale).add_(mean/4)
        out[model.sources.index("other")].add_(mix-out.sum(0))
    if not torch.isfinite(out).all():raise ValueError('Invalid result')
    peak=out.abs().max().item()
    if peak>1:out.div_(peak)
    return [out[model.sources.index(k)].contiguous().numpy() for k in ('vocals','drums','bass','other')]

class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kw):
        super().__init__(*args,directory=str(Path(__file__).parent/'web'),**kw)
    def do_GET(self):
        if self.headers.get('Host')!=address:return self.send_error(403)
        if self.path!='/api/demucs':return super().do_GET()
        self.send_response(200)
        self.send_header('Cache-Control','no-store')
        self.end_headers()
        self.wfile.write(b'flow-htdemucs-v1')
    def do_POST(self):
        if (self.path!='/api/demucs' or self.headers.get('Host')!=address or
            self.headers.get('Origin')!='http://'+address or
            self.headers.get('Content-Type')!='application/octet-stream'):
            return self.send_error(403)
        try:n=int(self.headers.get('Content-Length','0'))
        except ValueError:return self.send_error(400)
        if n<16 or n%8 or n>44100*8*360:return self.send_error(413)
        if not lock.acquire(False):return self.send_error(409)
        try:
            payload=bytearray(n)
            if self.rfile.readinto(payload)!=n:return self.send_error(400)
            try:parts=separate(payload)
            except Exception as exc:
                print(exc,file=sys.stderr)
                return self.send_error(503)
            self.send_response(200)
            self.send_header('Content-Type','application/octet-stream')
            self.send_header('Cache-Control','no-store')
            self.send_header('Content-Length',str(n*4))
            self.end_headers()
            for part in parts:self.wfile.write(memoryview(part).cast('B'))
        except (BrokenPipeError,ConnectionResetError):pass
        finally:lock.release()

if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',8765),Handler) as server:
        print('Flow DJ sur http://'+address,flush=True)
        if '--no-browser' not in sys.argv:webbrowser.open('http://'+address)
        server.serve_forever()
