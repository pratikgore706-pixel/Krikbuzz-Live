cd /home/user/krikbuzz-live; mkdir -p web/public/film /tmp/st
S="0 0.1 0.2 0.3 0.39 0.45 0.535 0.58 0.68 0.75 0.806 0.83 1"
node scripts/.lab.mjs /tmp/st/wide 1440x810 $S >/dev/null & node scripts/.lab.mjs /tmp/st/tall 540x1170 $S > /dev/null & wait
python3 - <<'P'
from PIL import Image
S="0 0.1 0.2 0.3 0.39 0.45 0.535 0.58 0.68 0.75 0.806 0.83 1".split()
for k in ('wide','tall'):
    for i,s in enumerate(S): Image.open(f'/tmp/st/{k}-{s}.jpg').save(f'/home/user/krikbuzz-live/web/public/film/{k}-{i:02d}.webp',quality=82 if i in(0,12) else 74,method=6)
P
du -ch web/public/film/* | tail -1; ls -l web/public/film | awk '{print $5,$9}' | sort -n | tail -3
