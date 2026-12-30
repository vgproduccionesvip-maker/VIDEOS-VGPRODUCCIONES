"""Lectura de script_src.txt: líneas «#V|N|Fase» o «#H|N|Fase» y «pNN|texto». Comentarios con «//»."""
import re


def split_sentences(text):
    parts = re.split(r'(?<=[.?!…])\s+(?=[¿¡A-ZÁÉÍÓÚÑ0-9«"])', text.strip())
    return [p.strip() for p in parts if p.strip()]


def parse(path, fmt):
    """Devuelve fases: [{'n', 'name', 'paragraphs': [{'pid', 'text', 'sentences': [...]}]}] del formato pedido ('h' o 'v')."""
    phases, cur, active = [], None, False
    for raw in open(path, encoding='utf-8'):
        line = raw.strip()
        if not line or line.startswith('//'):
            continue
        if line.startswith('#'):
            f, n, name = (line[1:].split('|') + ['', ''])[:3]
            active = f.strip().lower() == fmt
            if active:
                cur = {'n': int(n), 'name': name.strip(), 'paragraphs': []}
                phases.append(cur)
            continue
        if active and '|' in line:
            pid, text = line.split('|', 1)
            cur['paragraphs'].append({'pid': pid.strip(), 'text': text.strip(), 'sentences': split_sentences(text)})
    return phases


def phase_text(ph):
    """Texto para ElevenLabs: párrafos separados por línea en blanco."""
    return '\n\n'.join(p['text'] for p in ph['paragraphs'])
