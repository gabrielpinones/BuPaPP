import re, sys
from playwright.sync_api import sync_playwright
env = open('/home/kripi/Documentos/GitHub/BuPaPP/Backend/.env').read()
pw = re.search(r'^ADMIN_SEED_PASSWORD=(.*)$', env, re.M).group(1).strip().strip('"')
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/opt/brave-origin-bin/brave', headless=True)
    pg = b.new_page(viewport={'width': 1440, 'height': 1100})
    pg.goto('http://localhost:3121/admin/ingresar')
    pg.get_by_label('Correo').fill('ceo@voybus.cl')
    pg.get_by_label('Contraseña').fill(pw)
    pg.get_by_role('button', name='Ingresar').click()
    pg.wait_for_url('**/admin')
    pg.wait_for_selector('.recharts-surface')
    pg.wait_for_timeout(1500)
    pg.screenshot(path=sys.argv[1], full_page=True)
    b.close()
