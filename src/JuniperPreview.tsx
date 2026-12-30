import { SiteReview } from "./SiteReview";
import { useState } from "react";
import { ArrowLeft, ArrowRight, Maximize2 } from "lucide-react";
import { Dialog, Button } from "./ui";
type Preview = { id?: string; record?: number; payments?: boolean };
function Store({
  review = false,
  id,
  record,
  payments,
}: Preview & { review?: boolean }) {
  const [paid, pay] = useState("");
  const [flip, swap] = useState(false),
    [above, reorder] = useState(false);
  const [index, choose] = useState(0),
    [contact, toggle] = useState(false),
    [sent, send] = useState(false);
  const [name, tint, bg] = [
    ["Clay", "#a95739", "#f1d5bc"],
    ["Olive", "#606c48", "#dfe3ca"],
    ["Sand", "#bc946d", "#ece1d2"],
  ][index];
  const site = (
    <div
      className={
        "boutique" + (flip ? " flipped" : "") + (above ? " above" : "")
      }
    >
      <div className="row">
        <strong>JUNIPER</strong>
        <button onClick={() => toggle(!contact)}>
          {contact ? "Collection" : "Contact"}
        </button>
      </div>
      {contact ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(true);
          }}
        >
          <h2>Ask about {name}</h2>
          <textarea
            required
            aria-label="Demo enquiry"
            placeholder="Your message"
          />
          <button>Preview enquiry</button>
          {sent && (
            <p role="status">Demo confirmation · No message was sent.</p>
          )}
        </form>
      ) : (
        <>
          <div className="collection" style={{ background: bg }}>
            <div>
              <small>Collection 01</small>
              <h2>
                Field notes
                <br />
                in {name}.
              </h2>
              <button onClick={() => choose((index + 1) % 3)}>
                Next look <ArrowRight />
              </button>
            </div>
            <svg
              viewBox="0 0 230 270"
              aria-label="Illustrated overshirt"
              role="img"
            >
              <path
                d="M60 46L91 32H143L172 46 195 65 226 205 194 220 159 108 170 249Q119 260 59 250L68 110 33 220 4 205 34 64Z"
                fill={tint}
              />
              <g stroke="#402b22" strokeOpacity=".4" fill="none">
                <path d="M63 49L68 110 49 205M169 49L159 108 179 204M110 62V253M120 62V253M61 241Q119 248 169 240M7 191L37 203M189 202L222 190" />
                <path
                  fill="#fff"
                  fillOpacity=".08"
                  d="M78 101H104V134L91 140 78 134ZM127 101H154V134L140 140 127 134ZM72 55L92 15 139 15 158 55 133 76 115 59 98 76Z"
                />
                <path
                  fill="#2f1c14"
                  fillOpacity=".55"
                  d="M92 15Q115 27 139 15L115 59Z"
                />
              </g>
              {[85, 115, 145, 175, 205, 235].map((y) => (
                <circle key={y} cx="115" cy={y} r="2.5" fill="#efdbb9" />
              ))}
            </svg>
          </div>
          {payments && (
            <div>
              <Button onClick={() => pay(name)}>Simulate online payment</Button>
              {paid && (
                <p role="status">
                  Payment preview for {paid} · No money charged.
                </p>
              )}
            </div>
          )}
          <div className="swatches">
            {["Clay", "Olive", "Sand"].map((n, i) => (
              <button
                key={n}
                aria-pressed={index === i}
                onClick={() => choose(i)}
              >
                {n}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
  return review ? (
    <>
      <div className="reg-tools">
        <Button
          disabled={contact}
          aria-pressed={flip}
          onClick={() => swap(!flip)}
        >
          Swap image and text
        </Button>
        <Button
          disabled={contact}
          aria-pressed={above}
          onClick={() => reorder(!above)}
        >
          Move colours {above ? "below" : "above"}
        </Button>
      </div>
      <SiteReview
        id={id}
        record={record}
        page={contact ? "Contact" : name + " collection"}
        layout={[
          flip ? "Move the product image to the left." : "",
          above ? "Place colour choices above the collection." : "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        {site}
      </SiteReview>
    </>
  ) : (
    site
  );
}
export function JuniperPreview(props: Preview) {
  const [open, toggle] = useState(false);
  return (
    <>
      <Store {...props} />
      <Button onClick={() => toggle(true)}>
        <Maximize2 />
        Open website preview
      </Button>
      {open && (
        <Dialog
          title="Juniper Studio · Demo website"
          close={() => toggle(false)}
        >
          <Store {...props} review />
        </Dialog>
      )}
    </>
  );
}
