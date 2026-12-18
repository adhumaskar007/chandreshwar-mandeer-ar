import asyncio,base64,subprocess,sys,cv2
from playwright.async_api import async_playwright
im=cv2.imread('marker_target.png'); w=int(sys.argv[1]) if len(sys.argv)>1 else 640; im=cv2.resize(im,(w,round(im.shape[0]*w/im.shape[1])),interpolation=cv2.INTER_AREA); im=cv2.GaussianBlur(im,(0,0),.6); cv2.imwrite('marker_target_s.png',im); print(im.shape)
async def main():
    s=subprocess.Popen([sys.executable,'-m','http.server','8123'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    try:
        async with async_playwright() as p:
            b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']); g=await b.new_page(); g.on('console',lambda m:print('>',m.text[:200])); await g.goto('http://127.0.0.1:8123/compile.html'); await g.wait_for_function('window.ready'); g.set_default_timeout(900000); r=await g.evaluate('run()'); open('site/plan/plan.mind','wb').write(base64.b64decode(r['b'])); print(r['t'],r['m'],len(r['b'])*3//4); await b.close()
    finally: s.kill()
asyncio.run(main())
