// The machine that routedns-rs runs on, and what it uses of it.

import { useState } from "react";
import { useData, type Machine, type Usage } from "./api";
import { number, Plot } from "./chart";
import { bytes, count, day, duration, plural, share } from "./format";
import type { IconName } from "./icons";
import { t } from "./lang";
import { Figures, Problem, Text } from "./parts";
import { Ranges, useHours } from "./ranges";

type Metric = "cpu" | "memory" | "load" | "network";

const percent = (value: number) => `${value < 10 ? value.toFixed(1) : Math.round(value)}%`;
const speed = (value: number) => `${bytes(value)}/s`;
const since = (time: string) => duration((Date.now() - Date.parse(time)) / 1000);

export function System() {
  const [hours, setHours] = useHours();
  const [metric, setMetric] = useState<Metric>("cpu");
  const { data, error, isMissing, isStale } = useData<Machine>(`system?hours=${hours}`, 5);
  const problems = data ? findProblems(data) : [];
  const figures: [Metric, string, string][] = data ? [
    ["cpu", "CPU", percent(data.now.cpu)],
    ["memory", "RAM", percent(data.now.memory)],
    ["load", "Load", data.now.load.toFixed(2)],
    ["network", "Network", speed(data.now.received + data.now.sent)],
  ] : [];
  return (
    <>
      <div className="top dashtop titled">
        <h1>System</h1>
        {!isMissing && <Ranges hours={hours} onChange={setHours} />}
      </div>
      {isMissing ? <p className="empty">{t("এই ভার্সনের routedns-rs মেশিনের হিসাব দেয় না।", "This version of routedns-rs doesn't measure the machine.")}</p> : <Problem error={error} />}
      {data && (
        <div className={isStale ? "stale" : ""}>
          {problems.length > 0 && <ul className="warns">{problems.map((problem) => <li key={problem.title} className="row"><Text {...problem} /></li>)}</ul>}
          <section className="panel">
            <Figures value={metric} options={figures} onChange={setMetric} />
            <Over data={data} metric={metric} />
            {data.first && Date.parse(data.first) - Date.parse(data.from) > hours * 36_000 && !isStale && (
              <p className="note">{t(<>হিসাব শুরু {day(data.first, true)} থেকে</>, <>Since {day(data.first, true)}</>)}</p>
            )}
          </section>
          <div className="tops">
            <Cpu data={data} />
            <Memory data={data} />
            <section className="panel">
              <h2>Network</h2>
              <dl className="kv">
                <div><dt>{t("আসছে", "In")}</dt><dd>{speed(data.now.received)}</dd></div>
                <div><dt>{t("যাচ্ছে", "Out")}</dt><dd>{speed(data.now.sent)}</dd></div>
                <div><dt>{t("খোলা সংযোগ", "Open connections")}</dt><dd>{count(data.network.connections)}</dd></div>
                <div>
                  <dt>{t("হারানো UDP প্যাকেট, 1 ঘণ্টায়", "Lost UDP packets in 1 hour")}</dt>
                  <dd>{data.network.lost > 0 ? <span className="pill error">{count(data.network.lost)}</span> : "0"}</dd>
                </div>
              </dl>
            </section>
            <section className="panel">
              <h2>routedns-rs</h2>
              <dl className="kv">
                <div><dt>CPU</dt><dd>{percent(data.server.cpu)}</dd></div>
                <div><dt>RAM</dt><dd>{bytes(data.memory.server)}</dd></div>
                <div><dt>{t("খোলা ফাইল ও সংযোগ", "Open files and connections")}</dt><dd>{count(data.server.files)}{data.server.most_files !== null && ` / ${count(data.server.most_files)}`}</dd></div>
                <div><dt>{t("চলছে", "Running for")}</dt><dd>{since(data.server.started_at)}</dd></div>
              </dl>
            </section>
            <section className="panel">
              <h2>Disk</h2>
              {data.disks.map((disk) => <Meter key={disk.path} name={disk.path} part={disk.used / disk.total} value={`${bytes(disk.used)} / ${bytes(disk.total)}`} />)}
              <dl className="kv">
                <div><dt>{t("query ও হিসাব (SQLite)", "queries and numbers (SQLite)")}</dt><dd>{bytes(data.server.history)}</dd></div>
              </dl>
            </section>
            <section className="panel">
              <h2>OS</h2>
              <dl className="kv">
                {data.os.name && <div><dt>{t("নাম", "Name")}</dt><dd>{data.os.name}</dd></div>}
                <div><dt>Kernel</dt><dd>{data.os.kernel}</dd></div>
                <div><dt>Processor</dt><dd>{[data.os.processor, data.os.architecture].filter(Boolean).join(", ")}</dd></div>
                <div><dt>{t("মেশিন চলছে", "Machine running for")}</dt><dd>{since(data.os.started_at)}</dd></div>
              </dl>
            </section>
          </div>
        </div>
      )}
    </>
  );
}

type Known = Usage & { isKnown: boolean };

function join(points: (Known & { seconds: number })[]): Known {
  const known = points.filter((point) => point.isKnown);
  const all = known.reduce((sum, point) => sum + point.seconds, 0);
  const mean = (field: keyof Usage) => known.reduce((sum, point) => sum + point[field] * point.seconds, 0) / Math.max(all, 1);
  return { cpu: mean("cpu"), memory: mean("memory"), load: mean("load"), received: mean("received"), sent: mean("sent"), isKnown: known.length > 0 };
}

function Over({ data: machine, metric }: { data: Machine; metric: Metric }) {
  const cores = machine.cpu.cores.length;
  const series = machine.series.map((point) => ({ cpu: 0, memory: 0, load: 0, received: 0, sent: 0, ...point, isKnown: point.cpu !== undefined }));
  const data = { ...machine, series };
  const tell = (text: (point: Usage) => string) => (point: Known) => point.isKnown ? text(point) : t("সার্ভার বন্ধ ছিল", "The server was off");
  if (metric === "network") {
    const highest = Math.max(0, ...data.series.map((point) => point.received + point.sent));
    const [size, unit] = highest >= 1024 ** 2 ? [1024 ** 2, "MB"] : [1024, "KB"];
    return (
      <Plot
        data={data}
        join={join}
        value={(point) => (point.received + point.sent) / size}
        part={(point) => point.received / size}
        names={[t("যাচ্ছে", "Out"), t("আসছে", "In")]}
        tick={number}
        tell={tell((point) => speed(point.received + point.sent))}
        about={t(`প্রতি সেকেন্ডে কত ${unit}`, `${unit} per second`)}
      />
    );
  }
  if (metric === "load") {
    return <Plot data={data} join={join} value={(point) => point.load} highest={Math.max(cores, ...data.series.map((point) => point.load))} tick={number} tell={tell((point) => point.load.toFixed(2))} about={t(`${cores} core, তাই ${cores} মানে পুরো ব্যস্ত`, `${plural(cores, "core", "cores")}, so ${cores} is fully busy`)} />;
  }
  return <Plot data={data} join={join} value={(point) => point[metric]} highest={100} tick={(tick) => `${tick}%`} tell={tell((point) => percent(point[metric]))} about={metric === "cpu" ? t(`${cores} core মিলিয়ে`, `Of ${plural(cores, "core", "cores")}`) : t(`${bytes(data.memory.total)}-এর কত ভাগ`, `Part of ${bytes(data.memory.total)}`)} />;
}

const Meter = ({ name, part, value }: { name: string; part: number; value: string }) => (
  <div className="meter">
    <span>{name}</span>
    <span className={part >= FULL ? "track full" : "track"}><i style={{ width: `${100 * part}%` }} /></span>
    <b>{value}</b>
  </div>
);

function Cpu({ data: { cpu, load } }: { data: Machine }) {
  return (
    <section className="panel">
      <h2>CPU <span className="soft">{cpu.cores.length} core</span></h2>
      <div className={cpu.cores.length > 8 ? "cores many" : "cores"}>
        {cpu.cores.map((used, index) => <Meter key={index} name={String(index + 1)} part={used / 100} value={`${Math.round(used)}%`} />)}
      </div>
      <dl className="kv">
        <div><dt>{t("Load, 1, 5 ও 15 মিনিট", "Load, 1, 5 and 15 minutes")}</dt><dd>{load.map((value) => value.toFixed(2)).join(" / ")}</dd></div>
        <div><dt>{t("অন্য VM নিয়েছে (steal)", "Taken by other VMs (steal)")}</dt><dd>{percent(cpu.steal)}</dd></div>
      </dl>
    </section>
  );
}

function Memory({ data: { memory, swap } }: { data: Machine }) {
  const free = memory.total - memory.server - memory.others - memory.cache;
  const parts = [["server", "routedns-rs", memory.server], ["others", t("অন্য প্রোগ্রাম", "Other programs"), memory.others], ["cache", "Disk cache", memory.cache], ["free", t("খালি", "Free"), free]] as const;
  return (
    <section className="panel">
      <h2>RAM <span className="soft">{bytes(memory.total)}</span></h2>
      <div className="split" aria-hidden="true">{parts.map(([kind, , size]) => <i key={kind} className={kind} style={{ flexGrow: size }} />)}</div>
      <dl className="kv">
        {parts.map(([kind, name, size]) => <div key={kind}><dt><i className={`swatch ${kind}`} />{name}</dt><dd>{bytes(size)} <small className="soft">{share(size, memory.total)}</small></dd></div>)}
        <div><dt>Swap</dt><dd>{swap.total ? `${bytes(swap.used)} / ${bytes(swap.total)}` : t("নেই", "None")}</dd></div>
      </dl>
    </section>
  );
}

/** From when on a disk or the memory is nearly full. */
const FULL = 0.9;

function findProblems({ disks, now, load, cpu, network, server }: Machine) {
  const problems: { icon: IconName; title: string; note: string }[] = [];
  for (const disk of disks) {
    if (disk.used / disk.total < FULL) continue;
    problems.push({ icon: "disk", title: t(`Disk ${percent((100 * disk.used) / disk.total)} ভরা`, `The disk is ${percent((100 * disk.used) / disk.total)} full`), note: t(`${disk.path}, ${bytes(disk.total - disk.used)} খালি`, `${disk.path}, ${bytes(disk.total - disk.used)} free`) });
  }
  if (now.memory >= 100 * FULL) problems.push({ icon: "chip", title: t(`RAM ${percent(now.memory)} ব্যবহার হচ্ছে`, `${percent(now.memory)} of the RAM is in use`), note: t("পুরো ভরলে routedns-rs বন্ধ হয়ে যেতে পারে", "If it gets full, routedns-rs may be stopped") });
  if (load[2] > 1.5 * cpu.cores.length) problems.push({ icon: "chip", title: `Load ${load[2].toFixed(2)}`, note: t(`15 মিনিট ধরে ${cpu.cores.length} core-এর ক্ষমতার বেশি`, `More than ${plural(cpu.cores.length, "core", "cores")} can do, for 15 minutes`) });
  if (network.lost > 0) problems.push({ icon: "alert", title: t(`${count(network.lost)}টা UDP প্যাকেট হারিয়েছে`, `${plural(network.lost, "UDP packet", "UDP packets")} lost`), note: t("শেষ 1 ঘণ্টায়, এত দ্রুত এসেছে যে সার্ভার পড়তে পারেনি", "In the last hour. They came faster than the server could read them") });
  if (server.most_files !== null && server.files > 0.8 * server.most_files) problems.push({ icon: "alert", title: t("খোলা সংযোগের সীমা কাছে", "Close to the limit of open connections"), note: `${count(server.files)} / ${count(server.most_files)}` });
  return problems;
}
