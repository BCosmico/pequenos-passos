from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parents[1]
output = root / 'public/img/thumbs'
output.mkdir(exist_ok=True, parents=True)
for graph in (root / 'assets/thumbnails/src').glob('*.json'):
    with Image.open(graph.with_name(graph.stem + '_00001_.png')) as image:
        target = output / (graph.stem + '.webp')
        image.convert('RGB').resize((640, 394), Image.Resampling.LANCZOS).save(target, quality=85)
        if target.stat().st_size >= 60000:
            raise ValueError(f'{target} exceeds thumbnail budget')
