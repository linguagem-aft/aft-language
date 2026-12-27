"""Quanto custa abrir um programa: com o motor, sem ele e em partes."""
import os
import subprocess
import sys
import tempfile
import time

SEM_MODULO = "out 1\n"
COM_MODULO = "adopt Arcane.Text as T\nout T.slug(\"a b\")\n"
CARREGAR = ("import time; a = time.perf_counter(); from alloy import lancador, ponte_motor; "
            "b = time.perf_counter(); ponte_motor.carregar(lancador.ponte()); c = time.perf_counter(); "
            "print(f'  importar {(b - a) * 1000:.1f} ms, abrir a biblioteca {(c - b) * 1000:.1f} ms')")


def menor(comando, **mais):
    vezes = []
    for _ in range(11):
        a = time.perf_counter()
        subprocess.run(comando, stdout=subprocess.DEVNULL, env=dict(os.environ, **mais), check=True)
        vezes.append(time.perf_counter() - a)
    vezes.sort()
    return f"{vezes[0] * 1000:.0f} ms (meio {vezes[5] * 1000:.0f})"


with tempfile.TemporaryDirectory() as pasta:
    print("python vazio:", menor([sys.executable, "-c", "pass"]))
    for nome, fonte in (("sem módulo", SEM_MODULO), ("com módulo", COM_MODULO)):
        arq = os.path.join(pasta, "p.al")
        with open(arq, "w", encoding="utf-8") as f:
            f.write(fonte)
        for motor in "10":
            print(f"{nome}, motor={motor}:", menor(["alloy", "run", arq], ALLOY_MOTOR=motor))
    for _ in range(3):
        subprocess.run([sys.executable, "-c", CARREGAR], check=False)
