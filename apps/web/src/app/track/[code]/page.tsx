"use client";

import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, CircleHelp, MapPin, Package, Route, Truck } from "lucide-react";
import { API, API_CONFIGURED } from "../../../lib/api";


type StatusEvent = { toStatus: string; reason: string; createdAt: string };
type Tracking = {
  trackingCode: string;
  status: string;
  originName: string;
  destName: string;
  eta: string | null;
  updatedAt: string;
  statusEvents: StatusEvent[];
};

export default function TrackPage({ params }: { params: Promise<{ code: string }> }) {
  const [code, setCode] = useState("");
  const [query, setQuery] = useState("");
  const [record, setRecord] = useState<Tracking | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    params.then(({ code: routeCode }) => {
      const trackingCode = decodeURIComponent(routeCode);
      setCode(trackingCode);
      setQuery(trackingCode);
      if (!API_CONFIGURED) { setError("Shipment tracking isn't connected for this hosted preview yet."); return; }
      fetch(`${API}/v1/track/${encodeURIComponent(trackingCode)}`)
        .then(async (response) => {
          const json = await response.json();
          if (!response.ok) throw new Error(json.error?.message ?? "We couldn't find that shipment.");
          setRecord(json.data as Tracking);
        })
        .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Tracking is unavailable."));
    });
  }, [params]);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = query.trim();
    if (value) location.href = `/track/${encodeURIComponent(value)}`;
  }

  const timeline = record?.statusEvents.slice().reverse() ?? [];

  return (
    <main className="track-page">
      <nav className="home-nav wrap">
        <Link className="brand" href="/">
          <span className="brand-mark"><Route size={20} /></span>
          <span>route<span className="brand-light">sphere</span></span>
        </Link>
        <Link className="nav-login" href="/sign-in">Operations sign in <ArrowRight size={15} /></Link>
      </nav>

      <section className="track-card">
        <div className="track-card-kicker"><Package size={16} /> SHIPMENT TRACKING</div>
        <h1>Track your delivery</h1>
        <p>Follow the latest update for your shipment.</p>

        <form onSubmit={search} className="track-search">
          <input value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Tracking number" placeholder="Enter a tracking number" />
          <button className="button button-primary">Track <ArrowRight size={16} /></button>
        </form>

        {error ? (
          <div className="tracking-error" role="status">
            {error}
            <small>Double-check the tracking number or contact the sender.</small>
          </div>
        ) : (
          <div className="track-result">
            <div className="track-result-head">
              <span>
                <b>{record ? record.status.replaceAll("_", " ") : "Looking up shipment"}</b>
                <small>{record?.trackingCode ?? code}</small>
              </span>
              {record && <span className={`status-tag status-${record.status.toLowerCase()}`}>{record.status.replaceAll("_", " ")}</span>}
            </div>

            {record ? (
              <>
                <div className="track-route">
                  <span><i /> PICKUP <b>{record.originName}</b></span>
                  <ArrowRight size={16} />
                  <span><i /> DELIVERY <b>{record.destName}</b></span>
                </div>
                <div className="track-eta">
                  <span>ESTIMATED ARRIVAL</span>
                  <b>{record.eta ? new Date(record.eta).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "Not available yet"}</b>
                  <small>Last updated {new Date(record.updatedAt).toLocaleString()}</small>
                </div>
              </>
            ) : (
              <div className="track-empty">
                <div className="track-map-icon"><MapPin size={20} /><span /></div>
                <b>Checking shipment details</b>
                <p>We'll show the latest update as soon as we find a match.</p>
              </div>
            )}

            <div className="timeline">
              {timeline.length > 0 ? timeline.map((event, index) => (
                <div className={`timeline-item ${index === timeline.length - 1 ? "done" : ""}`} key={`${event.createdAt}-${event.toStatus}`}>
                  <span>{index === timeline.length - 1 ? <Check size={12} /> : event.toStatus === "DELIVERED" ? <Package size={12} /> : <Truck size={12} />}</span>
                  <div>
                    <b>{event.toStatus.replaceAll("_", " ")}</b>
                    <small>{event.reason} · {new Date(event.createdAt).toLocaleString()}</small>
                  </div>
                </div>
              )) : (
                <>
                  <div className="timeline-item"><span><Check size={12} /></span><div><b>Order placed</b><small>Updates appear as the shipment moves.</small></div></div>
                  <div className="timeline-item"><span><Truck size={12} /></span><div><b>In transit</b><small>Waiting for carrier update</small></div></div>
                  <div className="timeline-item"><span><Package size={12} /></span><div><b>Delivered</b><small>Proof of delivery is recorded by the carrier</small></div></div>
                </>
              )}
            </div>
          </div>
        )}

        <div className="track-help"><CircleHelp size={15} /> For shipment details, contact the sender.</div>
      </section>
      <Link className="back-home track-back" href="/"><ArrowLeft size={15} /> Back to RouteSphere</Link>
    </main>
  );
}
