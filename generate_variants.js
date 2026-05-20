#!/usr/bin/env node

"use strict";

const fs = require("fs");
const path = require("path");
const generator = require("./task_generator.js");

const DEFAULT_SOURCE = "единый_источник_ВПР_7_8.json";

main();

function main() {
  try {
    const args = parseArgs(process.argv.slice(2));
    const sourcePath = path.resolve(process.cwd(), args.source || DEFAULT_SOURCE);
    const source = readSource(sourcePath);
    const count = Number(args.count || 20);
    const result = args.task
      ? generator.generateDataset(source.tasks, {
          taskId: args.task,
          count,
          seedBase: args.seed || `task-${args.task}-${Date.now()}`,
        })
      : generator.generateDataset(source.tasks, {
          count,
          seedBase: args.seed || `first-stage-${Date.now()}`,
        });

    result.source_file = path.relative(process.cwd(), sourcePath);

    const outPath = path.resolve(
      process.cwd(),
      args.out || defaultOutPath(args.task, count),
    );
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, `${JSON.stringify(result, null, 2)}\n`, "utf8");

    console.log(`Generated ${result.produced_count}/${result.requested_count} variants`);
    console.log(`Output: ${path.relative(process.cwd(), outPath)}`);
  } catch (error) {
    console.error(error.message);
    console.error("");
    printUsage();
    process.exit(1);
  }
}

function readSource(sourcePath) {
  const json = JSON.parse(fs.readFileSync(sourcePath, "utf8"));
  if (!json || !Array.isArray(json.tasks)) {
    throw new Error("В исходном JSON не найден массив tasks.");
  }
  return json;
}

function defaultOutPath(taskId, count) {
  if (taskId) {
    return path.join("generated", `task_${taskId.replaceAll(".", "_")}_${count}.json`);
  }
  return path.join("generated", `first_stage_${count}.json`);
}

function parseArgs(argv) {
  const args = {};

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      printUsage();
      process.exit(0);
    }

    if (!arg.startsWith("--")) {
      throw new Error(`Неизвестный аргумент: ${arg}`);
    }

    const key = arg.slice(2);
    const value = argv[i + 1];
    if (!value || value.startsWith("--")) {
      throw new Error(`Для --${key} нужно указать значение.`);
    }

    args[key] = value;
    i += 1;
  }

  return args;
}

function printUsage() {
  console.error("Использование:");
  console.error("  node generate_variants.js --count 20");
  console.error("  node generate_variants.js --task 7.1 --count 20");
  console.error("  node generate_variants.js --task 7.1 --count 50 --out generated/task_7_1_50.json");
}
