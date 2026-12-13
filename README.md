# 8085 Virtual Lab Trainer (SDA-8085-STA)

Practice Intel 8085 microprocessor lab experiments at home on an authentic **SDA-8085-STA** trainer kit simulator—complete with the exact `RESET`, `A` (Assembler), `M` (Memory), `X` (Register), `G` (Execute) workflow, dedicated hardware keypad, level-by-level curriculum (Aliah University `ECEUGPC14` Assignments 1–8 + Level 9 Exam Specials), separate exercises for each De Morgan law, visualizers, and automated exam grading.

## Local Development

Zero external build tools or npm packages are required. Serve the static folder using Python:

```bash
cd 8085-lab-trainer
python -m http.server 8080
```

Then open `http://localhost:8080` (and `http://localhost:8080/tests/verify.html` to run the full 246-opcode + curriculum test suite).

## Deploying to Vercel

This project is structured as a zero-config static ES-module web app with `vercel.json`:

1. Push the `8085-lab-trainer` folder (or parent repo with **Root Directory** set to `8085-lab-trainer`) to GitHub/GitLab/Bitbucket and import it in [Vercel](https://vercel.com/new) with **Framework Preset: Other** and empty Build Command / Output Directory `.`
2. Or deploy directly using the Vercel CLI: `vercel --prod` inside `8085-lab-trainer`.
