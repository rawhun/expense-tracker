"use client"

import { useState, type CSSProperties } from "react"
import { Dialog } from "@base-ui/react/dialog"
import { RotateCcw, X } from "lucide-react"
import { money, type Currency, type Goal } from "@/lib/ledger"
import { Rings, ringPalette } from "./Rings"

function Seal() {
  return <div aria-hidden="true" className="achievement">
    <div className="ripple"/>
    {Array.from({ length: 28 }, (_, i) => (
      <i key={i} className="shard" style={{
        "--angle": i * 360 / 28 + "deg", "--travel": (i % 2 ? 126 : 139) + "px",
        "--shade": ringPalette[i % 3].color, "--wait": 490 + (i % 7) * 28 + "ms",
      } as CSSProperties}/>
    ))}
    <Rings items={ringPalette.map((_, i) => ({ percent: 100, label: "", tone: i }))}/>
    <svg className="seal-check" viewBox="0 0 60 60" fill="none">
      <path d="M12 30l12 12 24-25" pathLength="1" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  </div>
}

export function GoalCelebration({ goal, currency, close }: { goal: Goal; currency: Currency; close: () => void }) {
  const [play, setPlay] = useState(0)
  return <Dialog.Root open onOpenChange={visible => { if (!visible) close() }}>
    <Dialog.Portal>
      <Dialog.Backdrop className="modal-backdrop"/>
      <Dialog.Popup className="editor-dialog achieved">
        <Dialog.Close aria-label="Close" className="icon-btn modal-close"><X size={18}/></Dialog.Close>
        <Seal key={play}/>
        <div>
          <p className="achievement-caption">Goal reached</p>
          <Dialog.Title>{goal.title}</Dialog.Title>
          <Dialog.Description>{money(goal.saved, currency)} saved · {money(goal.target, currency)} target</Dialog.Description>
        </div>
        <div className="actions">
          <button className="btn secondary replay" onClick={() => setPlay(n => n + 1)}><RotateCcw size={16}/>Replay</button>
          <Dialog.Close className="btn">Done</Dialog.Close>
        </div>
      </Dialog.Popup>
    </Dialog.Portal>
  </Dialog.Root>
}
