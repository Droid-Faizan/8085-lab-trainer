# 8085 Lab Trainer

A browser-based Intel 8085 trainer-kit simulator and guided lab curriculum. Practice the SDA-8085-STA keypad workflow, write and run assembly programs, explore guided experiments, and check your work with generated challenges.

## Features

- Simulated SDA-8085-STA controls and `RESET`, `A` (Assembler), `M` (Memory), `X` (Register), and `G` (Execute) modes.
- 8085 assembler, disassembler, CPU, and 8255 PPI simulation.
- Guided experiments across nine levels, with code examples, visualizations, and challenge grading.
- A built-in verification page for the processor, kit workflow, and experiment curriculum.
- Dark and light themes; no build step or package installation required.

## Run locally

You'll need Python 3 or another local static-file server. From the repository root, run:

```bash
python -m http.server 8080
```

Open [http://localhost:8080](http://localhost:8080) in a modern browser. To run the verification suite, open [http://localhost:8080/tests/verify.html](http://localhost:8080/tests/verify.html); the results appear on the page.

## Project layout

```text
css/                 Application styles
src/
  core/              8085 CPU, assembler, and trainer-kit controller
  data/              Experiment curriculum and shared helpers
  ui/                Kit, lab, and visualization views
tests/               Browser-based verification runner
index.html           Application entry point
vercel.json          Static deployment configuration
```

## Deploy

The app is static and can be hosted by any web server that serves ES modules with the correct JavaScript content type. For Vercel, import this repository with **Framework Preset: Other**, leave the build command empty, and use `.` as the output directory. You can also deploy with the Vercel CLI from the repository root:

```bash
vercel --prod
```
