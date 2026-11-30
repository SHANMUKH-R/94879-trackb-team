"""experiments/b1_lag_sampler.py  (TEAM ADDITION, not part of the starter kit)

Samples consumer-group lag for featurizer_group on ticks.raw at a fixed
interval and writes one CSV row per sample:
  t_s, committed_offset (= CURRENT-OFFSET), log_end_offset, lag,
  featurizer CPU % and RSS (from ps), size of the features parquet file.

Read-only: it fetches committed offsets through the admin API and the
partition high watermark; it never joins featurizer_group.
"""
import argparse, csv, os, subprocess, sys, time, uuid
from confluent_kafka import Consumer, TopicPartition, ConsumerGroupTopicPartitions
from confluent_kafka.admin import AdminClient

ap = argparse.ArgumentParser()
ap.add_argument("--broker", default="localhost:9092")
ap.add_argument("--group", default="featurizer_group")
ap.add_argument("--topic", default="ticks.raw")
ap.add_argument("--pid", type=int, default=0, help="featurizer PID for CPU/RSS sampling")
ap.add_argument("--parquet", default="data/processed/features.parquet")
ap.add_argument("--interval", type=float, default=1.0)
ap.add_argument("--done-file", required=True, help="exists once the replay producer has finished")
ap.add_argument("--timeout", type=float, default=420)
ap.add_argument("--out", required=True)
a = ap.parse_args()

admin = AdminClient({"bootstrap.servers": a.broker})
wm = Consumer({"bootstrap.servers": a.broker, "group.id": f"lag_sampler_{uuid.uuid4().hex[:8]}", "enable.auto.commit": False})
tp = TopicPartition(a.topic, 0)

def committed():
    fut = admin.list_consumer_group_offsets([ConsumerGroupTopicPartitions(a.group)])[a.group]
    for p in fut.result(timeout=5).topic_partitions:
        if p.topic == a.topic and p.partition == 0:
            return max(p.offset, 0)
    return 0

def proc():
    if not a.pid:
        return "", ""
    r = subprocess.run(["ps", "-o", "%cpu=,rss=", "-p", str(a.pid)], capture_output=True, text=True).stdout.split()
    return (r[0], f"{int(r[1]) / 1024:.0f}") if len(r) == 2 else ("", "")

t0, zero_streak = time.time(), 0
with open(a.out, "w", newline="") as f:
    w = csv.writer(f)
    w.writerow(["t_s", "committed_offset", "log_end_offset", "lag", "featurizer_cpu_pct", "featurizer_rss_mb", "parquet_bytes"])
    while True:
        tick = time.time()
        try:
            c = committed()
            _, end = wm.get_watermark_offsets(tp, timeout=5, cached=False)
        except Exception as e:  # keep sampling through a transient broker error
            print(f"[sampler] {type(e).__name__}: {e}", file=sys.stderr)
            time.sleep(a.interval); continue
        cpu, rss = proc()
        if os.path.isdir(a.parquet):  # append-only featurizer: a folder of part files
            pq = 0
            for e in os.scandir(a.parquet):
                if e.name.startswith('.'):   # a part still being written; it is renamed a moment later
                    continue
                try:
                    pq += e.stat().st_size
                except FileNotFoundError:
                    pass
        else:
            pq = os.path.getsize(a.parquet) if os.path.exists(a.parquet) else 0
        w.writerow([f"{tick - t0:.1f}", c, end, end - c, cpu, rss, pq]); f.flush()
        zero_streak = zero_streak + 1 if (os.path.exists(a.done_file) and end > 0 and end - c == 0) else 0
        if zero_streak >= 3 or tick - t0 > a.timeout:
            print(f"[sampler] stop: {'drained' if zero_streak >= 3 else 'TIMEOUT'} at t={tick - t0:.1f}s lag={end - c}")
            break
        time.sleep(max(0.0, a.interval - (time.time() - tick)))
wm.close()
