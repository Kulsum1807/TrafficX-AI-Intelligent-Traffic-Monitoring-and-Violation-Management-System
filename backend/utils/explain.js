// Explainable AI: turns a detection into a human-readable decision timeline.
// A real CV service can send its own `explanation` in POST /api/violations;
// this generator is the fallback (and what the simulator uses).

const r1 = (n) => Math.round(n * 10) / 10;
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));

export function generateExplanation(type, { confidence = 0.9, trackId = 0, vehicleType = "vehicle", plateNumber = null } = {}) {
  const id = `#${trackId}`;
  const frames = randInt(8, 24);
  const plateStep = (t) =>
    plateNumber
      ? { t, label: "Number plate read", detail: `ANPR extracted ${plateNumber} from the cropped plate region` }
      : { t, label: "Number plate unreadable", detail: "ANPR could not extract a confident plate; vehicle logged by track ID only" };

  let summary;
  let steps;

  switch (type) {
    case "red_light": {
      const red = r1(rand(1.5, 6));
      summary = `${vehicleType} ${id} crossed the stop line while the signal was red.`;
      steps = [
        { t: 0, label: "Signal state: RED", detail: "Traffic-light classifier confirmed RED" },
        { t: r1(red * 0.35), label: `Vehicle ${id} tracked behind stop line`, detail: "Tracker kept a stable ID across frames" },
        { t: red, label: "Stop line crossed", detail: `Centroid crossed the virtual line while RED for ${red}s` },
        { t: r1(red + 0.8), label: "Vehicle continued through junction", detail: "No stop detected after crossing, ruling out a stopped-on-line case" },
        plateStep(r1(red + 1.1)),
      ];
      break;
    }
    case "stop_line": {
      summary = `${vehicleType} ${id} stopped beyond the marked stop line.`;
      steps = [
        { t: 0, label: `Vehicle ${id} decelerating`, detail: "Speed dropped below the stationary threshold" },
        { t: 1.4, label: "Stationary inside restricted zone", detail: `Front bumper was past the stop line for ${frames} frames` },
        plateStep(2.0),
      ];
      break;
    }
    case "no_helmet": {
      const score = r1(confidence * 100);
      summary = `Rider on ${id} detected without a helmet.`;
      steps = [
        { t: 0, label: `Motorcycle ${id} detected`, detail: "Vehicle class: motorcycle" },
        { t: 0.4, label: "Rider linked to motorcycle", detail: "Person box overlaps the motorcycle box (rider association)" },
        { t: 0.8, label: "Head region classified", detail: `no_helmet score ${score}% for ${frames} consecutive frames` },
        plateStep(1.5),
      ];
      break;
    }
    case "triple_riding": {
      summary = `Three persons detected on motorcycle ${id}.`;
      steps = [
        { t: 0, label: `Motorcycle ${id} detected`, detail: "Vehicle class: motorcycle" },
        { t: 0.5, label: "3 persons associated", detail: `3 person boxes overlap the motorcycle for ${frames} frames (limit: 2)` },
        plateStep(1.3),
      ];
      break;
    }
    case "wrong_side": {
      const m = randInt(12, 40);
      summary = `${vehicleType} ${id} travelled against the lane direction.`;
      steps = [
        { t: 0, label: "Lane direction defined", detail: "Allowed direction configured for this camera" },
        { t: 0.8, label: `Vehicle ${id} trajectory computed`, detail: `Motion vector opposes lane direction for ~${m} m` },
        { t: 2.2, label: "Persistent over multiple frames", detail: `${frames} consecutive frames, ruling out a tracking glitch` },
        plateStep(2.6),
      ];
      break;
    }
    case "overspeeding": {
      const speed = randInt(62, 92);
      const dist = 20;
      const secs = r1(dist / (speed / 3.6));
      summary = `${vehicleType} ${id} measured at ${speed} km/h in a 50 km/h zone.`;
      steps = [
        { t: 0, label: "Entered measurement zone", detail: "Crossed calibrated reference line A" },
        { t: secs, label: "Exited measurement zone", detail: `Crossed line B (${dist} m apart) after ${secs}s` },
        { t: secs, label: "Speed computed", detail: `${dist} m / ${secs}s = ${speed} km/h (limit 50 km/h)` },
        plateStep(r1(secs + 0.4)),
      ];
      break;
    }
    case "distracted_driving": {
      summary = `Driver of ${vehicleType} ${id} appears to be using a phone.`;
      steps = [
        { t: 0, label: `Vehicle ${id} detected`, detail: "Windscreen / driver region isolated" },
        { t: 0.7, label: "Phone-like object near driver", detail: `Object detected near ear/hand for ${frames} consecutive frames` },
        plateStep(1.4),
      ];
      break;
    }
    case "no_plate": {
      summary = `${vehicleType} ${id} has no readable number plate.`;
      steps = [
        { t: 0, label: `Vehicle ${id} tracked`, detail: "Rear/front plate region searched" },
        { t: 1.0, label: "Plate detector found nothing", detail: `No plate found across ${frames} attempts` },
      ];
      break;
    }
    default:
      summary = `Violation of type ${type} detected for ${id}.`;
      steps = [{ t: 0, label: "Rule triggered", detail: type }];
  }

  steps.push({
    t: r1(steps[steps.length - 1].t + 0.2),
    label: "Decision",
    detail: `Confidence ${Math.round(confidence * 100)}%. Flagged for human review (not auto-fined).`,
  });

  return { summary, steps };
}
