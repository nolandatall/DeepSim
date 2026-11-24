# DeepSim 0.9.62

Browser-based FRC 2019 strategy simulator. This local release includes separate cargo-ship end compartments, corrected carpet-level depots, slower unsecured cargo release, and thin green/red scoring guides during Sandstorm.

Drag the robot icon in either starting-position preview to choose a legal L1 or supported L2 start. Nearby legal footprints snap into place; invalid drops keep the previous position. L3 remains unavailable for starting. Position buttons remain available for keyboard use.

## Play on this Mac

Double-click **Open DeepSim.command**. Keep its Terminal window open while playing. The launcher opens http://localhost:4173 in your browser. Press Control-C in that Terminal window to stop the server. If macOS opens the launcher as text, open Terminal in this folder and run `zsh 'Open DeepSim.command'`.

The launcher uses an installed Node.js, or the existing Codex Node runtime on this Mac. On another computer, install Node.js from https://nodejs.org first. No package installation or build is required. The launcher serves singleplayer and private multiplayer rooms on this computer.

## Play a private multiplayer match

1. Open [DeepSim](https://deepspacesim-training.aceticisle1.chatgpt.site/) and select **Multiplayer → Create room**.
2. Share the room code. Each player opens DeepSim in their browser and enters it under **Join room**.
3. Choose a robot and alliance. Each side has three seats. The host can start with the connected roster, including uneven teams or a solo practice match.
4. The game uses the usual DeepSim driver controls. The match clock continues while a driver has a menu open or disconnects.

The multiplayer roster labels the three seats Alliance captain, First pick, and Second pick. Each driver chooses the starting piece for their own robot under **Your setup**. In the room, every driver can edit their own alliance’s cargo ship presets. Each side bay defaults to a NULL hatch and can be changed to cargo. The two front bays always start with cargo, as specified by the 2019 field setup rules. [FIRST 2019 Game Manual, Section 5.1.1](https://firstfrc.blob.core.windows.net/frc2019/Manual/Sections/Section05.pdf)

The local launcher remains available. To host on a local network, run `npm run start:lan` and use the same printed LAN address on each computer.

DeepSim attempts a WebRTC direct connection in the lobby. When all joined players connect, the host browser runs one shared 60 Hz simulation in a worker and sends roughly 25 snapshots a second. The HUD reads **Direct connection** during these matches. The host tab must stay open. If a browser or network blocks the connection, the whole room uses **Server connection** so everyone can still join the same match. Direct matches discover an available network path using Cloudflare STUN. The hosted room API handles lobby membership and signaling.

The host can choose **Connection → Server** to use the hosted match from the start. Server matches work over HTTPS across networks. Each driver writes to a separate input mailbox, while one server request stream advances the shared field and publishes snapshots. Other drivers can take over the clock if that stream stops. Only changed state is sent back to readers.

On the Node server, choose **Server** to run a room on the persistent match loop. It runs fixed 60 Hz physics and streams snapshots at 30 Hz by default. Set `DEEPSIM_SNAPSHOT_HZ=60` on the Node instance to test faster delivery. The HUD shows **Live server connection** once snapshots arrive, and clients resume polling if the stream is interrupted. Run `npm run start:lan` on one Node instance behind HTTPS, with streaming responses passed through to the client. Rooms live in memory and end if the Node process restarts.

The Render Blueprint in `render.yaml` configures a single free Oregon instance for a West Coast trial. It sets `DEEPSIM_DEFAULT_CONNECTION=server` so new rooms use push updates by default. Hosts can choose **Automatic · prefer Direct** in room settings. The free instance sleeps after inactivity. [Render web services](https://render.com/docs/web-services) · [Free plan behavior](https://render.com/docs/free)

To use the existing public DeepSim URL with a regional Node instance, first benchmark its HTTPS address with `npm run benchmark:multiplayer -- https://your-match-service.example`. Then set `DEEPSIM_NODE_ORIGIN` in the Sites runtime environment to that HTTPS origin. The public game routes the room directory, player inputs and live snapshots to that instance. Enable it between play sessions because room codes are specific to their backend. Clear the variable to return the public game to the D1-backed service.

Run `npm run benchmark:multiplayer` without an address to compare 30 and 60 Hz on loopback. The benchmark runs six clients with scripted driving and mechanism commands. It reports delivered snapshots per second, median and tail snapshot gaps, and time from a command being sent to its authoritative acknowledgment.

The default public build runs on the existing Sites origin with D1-backed room state. Versioned writes prevent overlapping requests from replacing each other's work. The server simulates the shared field, collisions and scoring on its own clock. The browser predicts local driving and the scoring approach at 60 Hz, and uses buffered interpolation for other robots and moving pieces. Key transitions and actions can send a priority request alongside the regular updates. The response acknowledges each processed action and includes the resulting state, so retries and out-of-order responses do not replay button presses or overwrite newer steering. Drive input held when scoring starts is ignored until the driver changes it or the approach finishes. An out-of-range multiplayer hatch attempt keeps the panel in the intake. This release supports up to six human drivers with standard robot handling. Buddy platforms and multiplayer replay capture are future work.

Publish future builds using the existing Sites project and the Worker build from `npm run build`. Install the build dependency with `npm ci` when needed. Preserve the `DB` binding and applied migrations.

Timed matches apply 2019 robot fouls and tech fouls to the scoreboard. Opponents receive 3 points for a foul and 10 for a tech foul. Protected HAB contact can award a Level 3 climb, and qualification rocket interference can award the Complete Rocket ranking point. The defense calls use the opposite cargo ship line and the robot's bumpers. The simulator pauses its pin countdown when bumper contact breaks and resumes it when contact returns within six feet. At six feet of bumper clearance, the blue three-second reset starts. Sandbox stays available for unrestricted practice. [FIRST 2019 Game Manual, Section 8](https://firstfrc.blob.core.windows.net/frc2019/Manual/Sections/Section08.pdf)

Multiplayer renders the local drivetrain, nearby cargo contacts, alignment and climb between physics steps. Motion from other players uses a buffer that grows with network jitter. Game pieces stay in the shared simulation until an intake or score is confirmed. The room catches up on delayed requests with bounded fixed steps and checks input expiry against each step. With render resolution set to Auto, multiplayer adapts its pixel budget to the viewport and measured frame cadence. Explicit resolution settings still apply.

Nearby multiplayer robots use the same bumper collision solver during local prediction and field simulation. Rendered poses also check clearance as snapshots are blended. Idle robots carry more angular momentum from off-center hits and coast briefly after bumper contact. The direct host receives each physics step locally, and the guest interpolates between predicted poses when reconciling incoming snapshots.

## Verification

Run `npm test` or `node --test tests/*.test.mjs` from this folder. The suite includes multiplayer room, shared scoring and robot-contact checks. Earlier browser checks and screenshots are in `research/v0934/`; earlier release evidence remains in the versioned research folders.

The supplied official game animation was reviewed around 0:39–0:44 for depot layout and 1:20–1:25 for cargo release. The cargo-ship model uses simplified geometry. Existing replay bay IDs remain compatible, but older recorded robot paths may not line up with the revised bay positions.

## HAB controls and descent

Press C to cycle supported climb levels (L2/L3); the current mode and C hint are always visible. Press H to align and climb. Mode changes are locked while climbing or carrying buddy partners. Match robots stay inside L3 after a climb. Sandbox allows L3 drive-off with a slower controlled descent. Terrain collision now checks the whole tilted underside, including platform-edge intersections and bumper bevel clearance.

## Missed hatch panels

Loose hatch panels now collide with rocket bodies, floor plinths, canopies, the cargo ship, and arena walls. Misses rebound and settle outside the structures; ground-intake robots can recover them. Attached scoring panels still use the normal scoring logic. New regression checks cover missed aligned shots on all rocket faces and levels, fast impacts, wall-adjacent contact, recovery by floor intake, and successful attachment.

## Elevator model

The carriage now travels as a child of the inner mast. Larger guide shoes wrap the rails, stage crossmembers connect the uprights, and reinforced overlapping forks join the intake to the carriage. Scoring reach and lift speed are unchanged.

## Presets and Sandstorm

NULL hatch presets score zero. Unsecured preset cargo starts at zero; attaching a hatch during Sandstorm adds 2 for the hatch and 3 for its cargo. Unsecured presets roll out without subtracting unearned points. Starting on L2 earns a one-time 6-point bonus when the whole bumper crosses the HAB line during Sandstorm; L1 earns 3. A green bonus message confirms the award.

## Closer alignment engagement

Scoring auto-align requires the robot center within 1.05 m of the port anchor (previously 1.25 m). Loading-station alignment requires the center within 0.45 m of the pickup pose (previously 0.65 m). Floor intake reach is unchanged.

## Phase display

FIELD RESET uses only the scoreboard phase label. The blocking overlay is removed; the three-second robot freeze remains. Teleoperated play is labeled TELEOP with a larger phase font.

## Replay playback

Replay playback interpolates robot and moving-piece poses between saved snapshots, reuses a render view per interval, and skips the large scene-state JSON comparison during playback. The time-based scrubber has visible vertical Sandstorm, Teleop, and Endgame ticks; click a marker to seek. Older full match recordings get fallback phase markers. Short clips only show phases within the recorded time span.

## Settings

Open Settings from the main menu or header. General controls FPS cap, FPS display, render resolution, shadows, fullscreen, default camera, camera FOV and match-cue volume. Input provides remappable keyboard actions, reset/unbind/conflict swapping, browser Gamepad axes/button maps, deadzone/sensitivity/inversion, and optional touch controls. Replay provides automatic saving and playback speed. Save applies and stores preferences in this browser; Cancel discards the draft. There is no account or online chat in DeepSim.

Drive speed and Auto-align time are in Advanced handling during setup. Higher auto-align percentages slow alignment movement and turning; reach and scoring accuracy are unchanged. Auto-align time can also be adjusted through Controls during play. The actual duration depends on approach distance and orientation.

## HUD and results

The compact driver panel shows L1/L2/L3 and Climb L2/L3. Climb H, camera Tab, Drop Q and restart backtick are in the bottom controls; keys remain remappable. Replay and Save replay are on the endscreen, which lists piece counts and points, secured preset cargo, Sandstorm, robot climb and supported partners. End sandbox opens the same summary for unlimited sessions.

Qualification-style practice RP follow manual Table 5-1: win 2 or tie 1; at least 15 HAB-climb points 1; one rocket with all six scored hatches and six cargo 1. A Playoff match type awards no RP. Singleplayer practice compares against the displayed opponent score; it does not model a complete opposing alliance.

Replay speed can be changed directly in the replay player from 0.25× through 4× without opening Settings. Settings still specifies the default speed.

## Pause and driver HUD (0.9.2)

Esc opens a pause menu with Resume, Settings, and Leave sandbox / Abort match. Match time, mechanisms, and physics stay paused until Resume; only Leave / Abort opens the exit confirmation. Settings returns to the pause menu. Sandstorm L2 starts crawl at 0.45 m/s until fully down on L1, then recover normal speed. Default turning is 115%, adjustable in Advanced handling. The HUD has larger piece counts, keycaps beside L1/L2/L3, Restart and Pause on the left, larger header controls, and a translucent bottom bar with a thin top edge.

## L2 climb approach (0.9.3)

When pressed against the L3 riser, climb assist first backs away to clear the chassis before aligning to the selected outer L2 lane. Assisted turns obey HAB terrain collision checks, preventing alignment from lifting the robot onto L3. Regression coverage includes both alliances, tank and swerve, native L2 climbers, forward/reverse approaches, and canceling the assist while pushing against L3.

## Cargo shots, intakes, and field (0.9.4)

Space shoots cargo into the cargo ship without moving or rotating the robot: the intake rises, then ejects along the current heading with inherited driving momentum. Gravity, aperture clearance, bay frames, net, and floor determine whether it is retained; missed shots become loose cargo. Rocket cargo and cargo-ship hatches retain auto-alignment. Cargo can enter an uncovered rocket level and roll out of either side without points. Ground pickups cancel immediately when reach is lost during lowering or transfer. Carpet rolling resistance is stronger.

Manual sections 4.2–4.5 informed the 32 white 18-inch alignment marks, alliance-colored HAB and cargo-ship lines, L1 front/side ramps with mitered corners, and flat rocket faces with cutouts. The gap between the cargo ships has a translucent polycarbonate enclosure. The field remains a simplified model; scoring trajectories are a training approximation.

## HAB corners and center cover (0.9.5)

Corner ramp triangles now meet along the raised-to-carpet ridge, with no flat triangle overlapping the carpet. Rendered ramps have 2 mm clearance and a depth bias to keep seams stable as the camera moves. The transparent cargo-ship center cover continues the adjacent ships’ lower walls, sloped shoulders, and narrow roof, with shared profile dimensions and slim edge framing.

## Archetype handling (0.9.6)

Eight archetypes include L2 Swerve and L3 Swerve. Every robot has distinct drive-speed, turn-speed, alignment-time, and acceleration defaults; all turn faster by default than in 0.9.5. The hangar lists default drive speed, turning rate, and alignment time. Advanced handling customizations stay separate per robot during a visit; Restore robot defaults resets only the selected robot. L2 Swerve has a quick two-level elevator, while L3 Swerve trades drive speed and acceleration for full rocket reach. Neither new archetype supports an elevated Sandstorm start.

| Robot | Drive (m/s) | Turn (°/s) | Auto-align time | Acceleration (m/s²) |
| --- | ---: | ---: | ---: | ---: |
| Tank | 3.30 | 191 | 100% | 12.0 |
| Hatch | 4.20 | 255 | 75% | 15.6 |
| Swerve | 4.07 | 229 | 80% | 14.4 |
| L2 Swerve | 3.51 | 263 | 85% | 10.8 |
| L3 Swerve | 2.96 | 215 | 110% | 9.0 |
| Ground Tank | 3.04 | 193 | 115% | 10.2 |
| Ground Swerve | 4.02 | 231 | 95% | 13.2 |
| Buddy | 2.55 | 186 | 130% | 8.4 |

## Starting-position drag bounds (0.9.7)

Invalid drag previews stay inside the HAB map with clearance for the full rotated chassis and border. The unclamped pointer position still determines whether a drop is legal; releasing outside or on an unsupported deck preserves the last selected legal start. Losing window focus or hiding the page cancels an active drag.

## Pre-match countdown (0.9.8)

Full matches and match restarts begin with a three-second countdown in the existing scoreboard clock. No additional overlay covers the field. Robot controls and physics wait until it finishes; the full Sandstorm and match clock begin afterward. Pause, Settings, Controls, and hidden tabs pause this countdown. Sandbox starts immediately. Countdown time is not added to match or replay timestamps.

## Stable camera and cargo spin (0.9.9)

Stable follow faces the red wall in the red half and blue wall in the blue half, regardless of the robot’s alliance or orientation. Crossing midfield smoothly orbits the camera at a consistent distance; a small center deadband prevents repeated direction flips. Cargo now has separate ground-contact friction for vertical-axis spin as well as rolling resistance, so a ball spinning in place settles to a complete stop.

## Loading-station clearance (0.9.10)

Loading stations now have their own collision bounds covering the frame and projecting feed shelf, including bumper bevels and front-intake clearance. Manual driving and station-assist turns use the same boundary. Tank assist backs off before turning when stopped against a shelf. Existing overlaps can back away, and both hatch and cargo loading remain available from the station approach area.


## HAB scoring by support (0.9.11)
The 2019 manual §5.3 (printed pages 37–38, PDF pages 41–42) bases HAB scoring on bumper height and support from the HAB level or higher. Scoring now checks actual chassis/foot contacts instead of requiring the climb animation to finish, and buddy partners use the same support qualification. A robot must still have fully left its HAB zone earlier in the match.

When a moving robot reaches the horn, powered driving, alignment, and climbing stop. Its final position is assessed five seconds later with the clock at zero; the deployed climber holds its pose and cannot continue its powered animation after time expires. Unpowered coasting and game-piece flight continue during assessment. Stationary robots without moving pieces are scored immediately.


## Frame pacing and smooth motion (0.9.12)
Live rendering now interpolates pooled robot, elevator, cargo, and partner poses between the unchanged 60-Hz physics steps. Frame caps use stable deadlines on higher-refresh displays. Fresh installations follow display refresh; existing saved FPS caps and controls are preserved. Automatic resolution uses the measured display cadence rather than assuming a 60-FPS target.

Loose cargo use two instanced draws with the same textured spheres and outlines. Shared immutable field materials and batched hatch geometry reduce repeated draw submissions. The game no longer rebuilds a nested JSON visual signature every animation callback, or refreshes hidden setup/results panels during driving.

The local 1280×720 driving comparison with a 120-FPS cap used 459 draw calls before and 260 after. Both runs were display-paced at about 60 FPS; this is a draw-work reduction, not a measured 120-FPS claim for Arc. CPU frame timings varied and did not demonstrate a reliable CPU-time reduction. See `research/v0912/validation.json` for timings and conditions.


## Hatch transfer and stable camera correction (0.9.13)
The live-render pose pool now removes absent fields when reusing an object. A loading-station assist previously left `type: station` and `stationZ` behind when the same buffer was reused by a scoring assist, routing the transfer visual through the loading-station animation. Expired pickup/release metadata is cleared as well. Tests cover station pickup followed by hatch scoring for every archetype, both alliances, and supported heights.

Stable follow has a 10% shorter horizontal offset and a matching reduction in camera height. Its alliance-facing behavior, midfield hysteresis, smooth turn, and independence from robot heading remain intact.


## Manual-inspired field models (included in 0.9.13)
Rockets now use a curved alliance/black nose, swept guardrail wings joined to the body, gray flat skins with rivet detail, black hook-tape strips, and circular-bulge hatch openings with the manual's neck extensions. The three round cargo ports and all existing scoring anchors/heights are preserved. The cosmetic model follows the supplied manual figures while retaining the simulator's established field placement.

Hatch panels keep their 19-inch outside diameter, 6-inch center hole and 3/16-inch thickness, with clear polycarbonate, a white perimeter tape ring, yellow/charcoal graphics and opposing 2019 marks. Shared textures, geometry and batched printed faces are used for ground, feeder, held, scored and robot-thumbnail panels.


## Cargo-ship camera and wing contacts (0.9.14)
Stable follow keeps the established visible-side view. Near the obscured cargo-ship scoring lane it smoothly orbits to that face, at the same distance and height, and returns when leaving the lane. Separate enter/leave bounds prevent camera chatter and robot rotation still has no effect on camera orientation.

The rendered rocket wings and cargo physics now share the wing silhouette and sweep definitions. Finite wing contacts reject cargo passing through the panels and guide rear-pocket overlaps toward the field. The rocket-body/guardrail corner also resolves sideways so a ball directly behind the body cannot remain pinned inside it. Coverage includes all four rockets, both wings, rolling/fast/airborne cargo, pressure from a robot, and recovery from existing overlaps.

## Cargo contacts and font trials (0.9.15)

Loose cargo now collides with the human player station, including recovery from old states behind its field-facing surface. Robot contacts include the chassis, elevator back and moving intake in the same tilted pose as the rendered robot. During a squeeze against static geometry, the robot yields to prevent the final wall correction placing cargo inside the robot. Floor pickups retain their explicit transfer path.

Match mode, robot name and drivetrain text are larger and bolder. Settings → General → Appearance offers live previews of Original, DM Sans, Manrope, Space Grotesk and Orbitron. Cancel restores the saved font; Save persists the choice in the existing browser settings. Variable fonts are self-hosted with their SIL Open Font Licenses in `dist/fonts/`.

Validation: 167 automated tests, plus browser font previews, cancellation, save/reload, full-match HUD layout, and actual rendered station/rocket pressure fixtures. See `research/v0915/validation.txt`.

## Default typeface (0.9.16)

Orbitron is now the default interface font, including initial CSS rendering, new browser settings, old settings without a font selection, invalid font fallback, and Restore defaults. Explicitly saved font selections still apply.

## Rocket camera and safe L1 starts (0.9.17)

Follow and Stable follow now ease toward an outside view of the nearby rocket scoring face, with separate views for hatch panels and cargo. Camera distance stays constant. Approach/exit hysteresis avoids boundary flicker; the previous camera resumes when leaving the rocket. Target framing includes the robot and selected scoring level. A face visible from outside remains opaque instead of fading because its own target intersects the old conservative occlusion volume. First-person Sandstorm vision stays unchanged.

Start validation, drag bounds and both preview icons now include the same 14 mm bumper bevel as HAB contact physics. A small seam clearance prevents a valid L1 start touching the L2/L3 deck. Previously accepted edge coordinates safely fall back or snap to a legal position instead of jumping upward at the first physics step.

Validation: 175 automated tests. Rocket view tests independently intersect rays against the rendered rocket mesh at all levels, all four rockets, both hatch faces and both camera modes. L1 regressions cover all archetypes, both alliances, center/outer lanes, legacy coordinates and preserved supported-L2 exits. Browser QA includes rocket views and dragging L3 Swerve beside the center-deck boundary, followed by a successful Sandstorm exit worth 3 points. See `research/v0917/validation.txt`.

## Steadier scoring camera (0.9.18)

Driving past rockets and cargo-ship scoring lanes no longer triggers proximity or side-selection orbits. Stable follow retains its field-half viewing direction. A single scoring controller serves both structures and both driver camera modes. An explicit scoring action selects the target once and eases into a view adjustment over 0.7 seconds, capped at 30 degrees for both orbit and viewing direction. It holds that angle and horizontal framing through piece release, selection changes, elevator changes and robot turns.

After the robot stays farther than 2.4 m from the scoring anchor for 0.55 seconds, the view returns over 0.85 seconds. Merely coming back near the structure cannot rearm it. Rocket obstruction fading now eases in/out with a 0.25-second clear delay to prevent flicker. Strongly oblique views retain the fade fallback where adjacent panels could still block the opening.

Validation: 185 tests. The rendered browser route showed only about 0.3 degrees of heading variation while Stable follow drove past the former proximity boundaries, and about 0.2 degrees in Follow with constant robot heading. An explicit rocket score made one 30-degree adjustment and held it after release. Departure, cargo-ship scoring and normal app loading were also checked. See `research/v0918/validation.txt`.

## Camera scope, robot details and cargo contacts (0.9.19)

The bounded scoring camera adjustment now applies only to Stable follow. Ordinary Follow tracks robot rotation during and after scoring. First-person Sandstorm vision is unchanged.

Robot decks now have battery, controller, power-distribution and cable details instead of the black lattice. Accent rails, drivetrain covers, elevator mounts and pulleys, shaped intake cheeks, and hatch pistons keep the simple outlined style while making the mechanisms more readable. Dimensions and handling remain the same.

An additional cargo attempt into a full rocket level performs the normal alignment and release animation, then rebounds from the front with a Not scored message. Existing cargo stays scored and no points are added.

Loose cargo contacts the cargo ship's narrow roof, lower walls, trays, finite net partitions, framing, tapered end fairings and shaped center enclosure instead of a full-height rectangular box. Descending cargo can enter a valid vacant bay through its upper opening using the existing scoring path; exterior cargo rolls or falls off. The physical roof still supports a ball placed on it. Cargo-ship scoring heights remain unchanged.

Validation: 192 tests passed. Browser fixtures checked both camera modes after scoring and turning, redesigned elevator and hatch robots, full-rocket rejection with unchanged score, and high drops into an open bay, beside the ship and onto its tapered end. See `research/v0919/validation.txt`.

## Lower rocket hatch rendering (0.9.20)

Solid rocket skins now use the opaque render pass until obstruction fading is active. Previously, forcing every rocket material into the transparent pass allowed the shell to overwrite graphics on the bottom two attached hatches from elevated views. Attached hatch layers render after a faded shell, with depth testing retained. Returning from fading restores the original transparency and depth-write settings. Scoring and model geometry are unchanged.

Validation: 194 tests passed. The before/after browser fixture reproduced the missing strips on both lower panels and verified intact graphics from front, left and right views, including fading. Tests cover all four rockets, six attached panels each, repeated fade/restore and separate material ownership. See `research/v0920/validation.txt`.

## Rocket fade shader refresh (0.9.21)

The opaque/transparent mode switch now refreshes the material shader when the mode changes. Without that refresh, a rocket drawn opaque in 0.9.20 retained the shader's forced alpha of 1 during fading, leaving solid-looking skins and a changing interior. Existing transition timing, target opacity and hatch layer ordering are retained. Opacity animation does not refresh the shader on every frame.

Validation: 195 tests passed. Browser comparison first drew both versions opaque, then activated fading: 0.9.20 blocked the striped background while 0.9.21 revealed it through the shell and nose. Repeated fade/restore and side views preserve the lower hatch graphics. See `research/v0921/validation.txt`.

## Remembered match setup (0.9.22)

Setup choices save automatically in this browser: committed robot, alliance, mode, exact legal starting position and facing, starting HAB and piece, match type, Sandstorm vision, per-robot advanced handling, and both alliances' cargo-ship presets. Full-match and sandbox layouts are stored separately, preserving sandbox empty bays when switching modes. Browsing uncommitted robots does not replace the selected robot's saved setup. Existing display/input settings and replay storage are separate.

Reload still opens the main menu; Singleplayer restores the saved setup. This does not resume an in-progress match. Saved starts are validated against the current robot's capabilities and legal footprint, with a safe default for invalid/unsupported starts. Bad or unavailable browser storage cannot prevent play. Choices stay on this browser and site origin; clearing site data clears them.

Validation: 200 tests passed. Browser reload checks restored Tank on blue L2-right facing the wall, cargo preload, Playoff and blind manual vision, mixed ship presets, then L3 Swerve on L1-right with custom handling and distinct sandbox empty bays. Switching back to match retained its earlier cargo layout. See `research/v0922/validation.txt`.

## Alignment progress and resolved cargo feedback (0.9.23)

A raised cargo release is no longer immediately labeled a miss. It stays unresolved while airborne or rolling on a structure; retention reports Cargo scored, while return to carpet or coming to rest outside a scoring flight reports Not scored once. An unresolved physical ship-shot handoff uses the same policy. Hatch and full-rocket rejection feedback remain unchanged.

Auto-align uses the existing mechanism bar with an Aligning label and green fill. Progress follows translation and heading error, elevator positioning and piece transfer. HAB/buddy approach alignment uses the same bar, including the clearance maneuver. Station and floor intake retain their intake progress. Waiting while blocked cannot complete navigation progress; cancellation removes the alignment indicator. Replay validation preserves the displayed progress.

A small arrow beside bay distance points toward the same target relative to the current camera's horizontal direction. It updates as the robot or camera moves, and hides when there is no current target/direction.

Validation: 206 tests passed. Browser fixtures checked the partially filled alignment bar and arrow, a successful L2 release with only the Cargo retained outcome, and a genuine miss with one Not scored outcome. Source-authored fixture controls are excluded from deployment. See `research/v0923/validation.txt`.

## Frame-synchronized bay direction (0.9.24)

The bay arrow and distance update immediately after each rendered field frame, using that frame's interpolated robot pose and actual camera heading. They no longer wait for the general HUD's 0.1-second refresh or mix a raw physics pose with a smoothed camera. A small indicator caches its elements and skips unchanged DOM writes; the rest of the HUD retains its existing update rate. Target selection uses the same nearest bay or current scoring assist without recomputing approach collision checks.

Validation: 208 tests passed. In a two-second browser turn fixture, the arrow changed on all 121 observed display frames. Tests cover per-frame pose/camera changes, stable DOM values, hidden targets, both alliances/pieces/levels and scoring-assist anchors. See `research/v0924/validation.txt`.

## Diagonal arrow stability (0.9.25)

The distance readout now reserves a fixed width, so changing Orbitron digit widths cannot shift the arrow sideways. When the nearest bay changes, the arrow makes a brief shortest-path turn; ordinary robot movement and camera rotation remain immediate and frame-synchronized. Rotation stays continuous across the ±180-degree boundary, and hiding/reappearing starts at the current bearing.

Validation: 210 tests passed. A two-second diagonal browser route changed through 13 distance values over 121 display frames: old number width moved the arrow horizontally by 10.63 px, fixed width by 0.00 px. Additional tests cover target-switch settling at 30/60/120 Hz, uninterrupted diagonal/camera tracking, angle wrap and hide/show. See `research/v0925/validation.txt`.


## Robot contacts and supported buddy loading (0.9.26)

All field robot bodies now use rotated bumper rectangles with vertical clearance,
low restitution, contact friction, and mass-weighted separation/impulses. The
solver handles every body in the field partners list, independent of archetype.
Static field and HAB traversal constraints also constrain collision corrections.
Rotation cannot deepen contact with another chassis. Idle partners lose momentum
to carpet friction. This is an upright training physics model, not a full rigid
body tipping or drivetrain traction simulation.

Advanced handling adds total robot weight (battery and bumpers included), shown
in kg and lb. Eight archetypes have distinct default masses. Per-archetype mass
customizations use the existing persisted handling preferences and replay schema.
The 35–85 kg slider is a practice tuning range, not a claim about rule legality.
Drive acceleration remains a separate handling control.

Buddy sessions now create their two field partners at session start in sandbox
as well as full matches. B deploys the actual support decks and rear boarding
ramps. Existing partners turn and drive toward those decks, remaining subject to
terrain, static obstacles and robot contacts. A partner is secured only when its
whole bumper footprint fits the deployed deck at the support height. Deck height
and width are shared between physics and rendering; the deck no longer follows
an arbitrary partner height. The supported robots are carried by the platform
constraint during the lift. Group climbing requires both robots to be supported;
HAB partner points check real deck support as well as the climber's HAB support.
B, or manual driving before climbing, unloads partners down the ramps before the
host can drive or retract the platforms. The current guided partner robots remain
practice allies; multiplayer drivers have not been implemented.

Validation: 219 automated checks; browser verification of weight changes and
reload persistence, Blue Buddy boarding, continuous supported lift and 36-point
sandbox result (12 host + 24 partners). Tests also cover Red boarding, blocked
approaches, mass-dependent impacts, diagonal pushing, pinned contacts, rotation,
unloading and replay support. See research/v0926/validation.txt.

Proposed multiplayer direction (not implemented): keep the browser 3D renderer;
run the shared simulation on a managed authoritative Node/WebSocket server.
Players send sequenced inputs; the server owns collisions, piece possession,
scoring, climb support and seeded randomness. Target 60 Hz physics, with compact
snapshots around 20–30 Hz and browser interpolation/local prediction, subject to
profiling. Begin with private room codes and configurable Red/Blue slots (1–3 per
alliance), then reconnects, shared replays and alliance-private preparation.
The host configures allowed robot tuning before ready-up. Buddy platforms would
load other players' real field entities. No hosting service or multiplayer code
has been added in this release.


## Contact torque, slower handling and rigid buddy mechanisms (0.9.27)

Robot contacts now locate the overlapping bumper faces and apply impulses at that
contact point, using rectangular chassis yaw inertia and each robot's mass. The
normal and friction impulses change both linear and angular velocity. Off-center
hits spin robots; centered head-on impacts do not create artificial spin. A
separate impactOmega state preserves collision spin across motor-control updates,
then carpet/drivetrain damping dissipates it. Turning into another chassis now
transfers contact force instead of rejecting the heading at the first overlap.
Static field/HAB traversal constraints still prevent rotation through structures.
Replay validation retains angular state. This remains an upright chassis model;
tire traction and tipping are simplified.

Practice partners now have distinct total masses of 64 and 68 kg, rather than the
previous 49 kg Hatch-specialist fallback. The Buddy chassis remains 74 kg. Loaded
partners contribute their mass and offset yaw inertia to the carrier. These are
training parameters, not measured weights for named 2019 teams.

All eight archetypes have 20% lower base driving speeds. Their existing turn-rate
parameters are unchanged. Default auto-align time scales increase by roughly 25%,
rounded to the UI's 5% steps. Explicit saved user handling overrides remain saved;
Restore robot defaults applies the new archetype presets.

Buddy deployment takes four seconds. Rigid decks unfold on side hinges before
fixed-size rear ramps unfold from their stowed position. The crossbar uses fixed
nested tubes with visible housing overlap rather than scaling a beam or growing
the plates. Ramp and deck poses use shared dimensions and keep clearance above
carpet and HAB surfaces. Before a group lift, the rear ramps fold upright over
about one second and remain visible/attached throughout the climb. The lift waits
for the ramps. Replay interpolation includes ramp folding.

With platforms extended, manual driving now crawls at at most 0.35 m/s with a
restricted yaw rate; it does not automatically unload the partners. The supported
assembly's footprint is checked against the field and HAB. Press B to unload;
partners descend the ramps before the decks fold up over four seconds. Solo
climbing waits for the mechanism to finish retracting.

Validation: 232 automated checks, including rigid geometry/visibility across all
mechanism poses, surface clearance on both HABs, nested tube overlap, crawl speed,
heavier partner boarding and climbing, torque/momentum/energy, spin damping and
replay state. Browser inspection compared centered and offset impacts, stepped
hinge/ramp deployment and folding, and checked updated setup values. See
research/v0927/validation.txt and its screenshots.


## Reference-inspired open cradles and contact resistance (0.9.28)

Reviewed sampled frames from both supplied November 16 recordings, including the
close view of the real 2019 cooperative lift. The revised visual uses open wheel
support cradles, narrow fork tips, nested lateral support tubes and visible lift
columns. Large solid side decks and upright gates are removed. Cradles stay level
in world space as the chassis tilts; their mesh sizes remain fixed. Boarding
contact is limited to the cradle bed and short 22 cm entry tips. The shared
support/score checks still require the actual partner bodies to fit the cradles.
This is a simplified reference-inspired mechanism, not an exact CAD reconstruction
of the partially obscured mechanism in the footage.

A ninth archetype, L2 Swerve Buddy, shares the same two-partner climb system and
uses camera-relative swerve. Its scoring reach is capped at L2, independently of
its L3 HAB climb. It has separate handling defaults and mass.

Impact yaw is dissipated more strongly on the driven robot (16/s versus 7/s for
passive robots), allowing the driver's motor control to resist being dragged into
another robot's spin without deleting reaction torque. The exact damping
integration uses an analytic stop threshold to stay independent of frame rate.
Idle partners now combine stronger viscous resistance (10/s) with 1.8 m/s²
rolling resistance and stop exactly at rest. Their boarding motors compensate for
rolling resistance; unloading and assisted boarding still work.

Validation: 235 automated tests passed. Geometry clearance also checks a pitched
and rolled chassis. Browser: new archetype selection, disabled L3 scoring,
actual two-partner boarding, fork-supported L3 climb and 36-point result. See
research/v0928/validation.txt and swerve-buddy.png. User videos remain outside
the repository and deployment.


## Folding ladder deployment and less coupled driving (0.9.29)

Reviewed sampled frames from the supplied RebuildSim, DeepSim and close-up team
ramp-deployment recordings. Buddy now stores four rigid ladder leaves per side
in compact stacks inside the bumper footprint. Deployment moves the folded stack
out, opens its two hinge axes sequentially above the floor, then lowers the frame
before partners approach. Reverse deployment folds it back. Leaf dimensions do
not change. Hinge pins are attached to the leaf seams; the former detached black
caps are removed. Connected fixed-length two-link supports replace isolated
uprights. Lateral tubes are below the carrier bumper and the partner bumpers.
The observed compact/unfold/lower/load/raise sequence is represented by a
simplified connected mechanism rather than an exact team CAD assembly.

Deployment pauses if a field robot obstructs either side's lowering envelope,
including its final step. The same sweep check blocks moving a partially opened
mechanism through a robot. Fully extended idle-body and HAB-surface checks include
both sides and interior samples, so a frame cannot enter a taller deck between its
corners. Intended rear boarding remains permitted after full deployment.

Bumper tangential friction drops from .45 to .18 to reduce grabby shared turning.
Driven yaw disturbance resistance increases from 16/s to 28/s; passive robots
retain finite reaction spin and rolling resistance. Releasing turn input stops
motor yaw more quickly (32 rather than 24 rad/s²), and release braking increases
from 1.45 to 1.8 times drive acceleration. Normal turn rates and base drive speed
presets are retained. These changes aim toward the supplied RebuildSim contact
and handling feel, not a claim of identical proprietary physics.

Validation: 239 tests passed, including compact stored footprint, rigid articulated
mesh clearance, sub-bumper tube height, both-side obstruction/resume, and extended
empty-frame HAB collision. Ladder-leaf static geometry is batched locally to
limit extra draw calls while hinge groups stay dynamic. See research/v0929.


## Two rectangular side-hinged buddy frames (0.9.30)

Revisited the supplied Quals 75 recording and close deployment footage. The
mechanism is two whole rectangular frames that stow upright beside the carrier
and hinge outwards. The four-quarter folding design in 0.9.29 was an incorrect
interpretation and has been removed, together with its sliding tubes and extra
support links. Each replacement is one rigid frame on a fixed side hinge; no
part grows or changes size, and the frames stay flat under partners during lift.
The existing pre-lift settling interval remains replay compatible.

Hinges sit outside the carrier bumper envelope, with mounting brackets below the
bumper. Collision checks follow all four bars through the opening/closing sweep
against field robots, and test the full frame against HAB terrain. Supported
partners retain actual body/support requirements and climb scoring.

Hatch placement now extends the intake to the mounted panel plane for the whole
stroke, including the final gap. The mechanism holds at full reach before scoring,
then retracts. Its fixed inner rails stay overlapped with the fork sleeves. The
placing pose is replay/live interpolated, and Sandstorm robot view shows the
actual moving panel during placement instead of the static held-piece overlay.

Validation: 241 automated tests passed. Browser checked upright/deploying frames,
two-partner loading, the 36-point group climb and replay; a temporary actual-scene
fixture checked mid-stroke/full-contact hatch poses, release and robot view. The
fixture was removed before packaging. See research/v0930.


## Slower scoring and compact internal buddy hinges (0.9.31)

Hatch scoring transfers take 1.75 seconds (previously 0.62), with a continuous
1.40-second placing stroke and a 0.50-second retraction. Rocket cargo transfer
takes 0.85 seconds (previously 0.28). HUD progress, mechanism animation and legacy
replay fallback share the same timing constants. Physics-based cargo-ship shots
retain their manual aim and flight behavior.

Swerve auto-align default time scales increase by about 15%, rounded to 5% UI
steps: Swerve 115%, L2 Swerve 120%, L3 Swerve 160%, Ground Swerve 140%, and L2
Swerve Buddy 185%. Manual speed/turn defaults and explicit saved handling overrides
are retained; Restore robot defaults applies the new presets.

The two whole rectangular buddy frames are 1.00 m wide by 0.54 m long, about 23%
narrower and 36% shorter than 0.9.30. Fixed hinges now sit at local x ±0.34 m,
inside the 0.76 × 0.87 m chassis perimeter, with the entire stowed frames inside
that perimeter. Hinges clear the top of the bumpers through the outward sweep.
The deployed frames incline gently outwards and level on the same hinges before
lifting. Partners move inward to ±0.98 m and rest on their central undersides,
with bumper overhang rather than needing frames as large as the entire robot.
Shared support heights and frame collision geometry follow this single-hinge
motion, including replay.

Validation: 245 automated tests passed. Browser verified 185% default alignment,
internal storage and partial deployment, two supported partners and a 36-point
L3 group climb. The actual-scene scoring fixture confirmed the longer stroke
and delayed release. See research/v0931.


## Low rearward-sloping buddy frames and bar contact (0.9.32)

Reviewed the supplied 18.55.11 deployment recording and revisited the original
Quals 75 climb frames. The real hinge is partly hidden in that footage; the
model now puts its clevis pivots low inside the chassis, below bumper height.
The two rigid frames still stow upright within the chassis perimeter, then
unfold outward and pitch rearward along the partners' driving direction. The
rear-edge pitch solves actual HAB/carpet contact and levels before lifting.
Buddy-only bumper sections and low chassis rails leave narrow clearance ports
for the moving crossbars. The upper buddy deck is narrowed to clear the stored
frames. No sliding, scaling, extra frame leaves or detached supports were added.

Boarding no longer uses an invisible flat approach wedge. A quasi-static contact
solver finds the lowest passenger body pose that clears the actual bars and
the ground. Overhanging wheels can stay on the ground while the bars support
the chassis; passengers rise with the frame as it levels. Every overlapping bar
is checked beneath the full passenger underside during boarding as well as
after loading. Carrier leveling synchronizes passengers in the same climb-start
event. Live/replay sampling interpolates passenger pitch/roll and frame leveling
together. Upright body tipping/traction remain simplified simulation mechanics.

Validation: 247 automated tests passed. New checks cover actual bar/bumper mesh
intersection through the hinge sweep, rear-edge terrain contact, and bar
clearance throughout boarding, leveling and lifting for both buddy archetypes
and both alliances. Browser verified loading, L3 climb, replay views and the
36-point result. See research/v0932.


## v0.9.33 — continuous intake and rotational cargo contact

Station transfers now start at the rendered supply piece and arrive at the
actual manipulator grip, including height and orientation. Floor pickups use
the same smooth arrival. Two-sided station hatches keep their plane instead of
flipping through the rollers. Sandstorm shows the actual held world-space
piece; removing the camera-attached duplicate avoids the end-of-intake pop.
The elevator-mounted camera sits slightly farther back/lower so the top of
the real held piece stays visible.

Full Match and Sandbox choices use larger 800-weight text. High elevator
cargo releases near the ship show manual-release guidance, with a Release
button and consistent directional arrow. L2/L3 physics-based bay entries are
preserved; rocket alignment heights no longer claim to be the only options.

Solo raising takes 3 seconds and traversal is 0.38 m/s. Buddy raising takes
4 seconds and traversal is 0.28 m/s. Deployment, boarding, leveling, landing,
and retraction timings are unchanged. Actual physical support still decides
end-of-match HAB points, including incomplete animations.

Cargo contacts sweep the robot's accepted translation and rotation through
physics substeps. Contact-point velocity includes yaw; bumper traction is
higher and restitution lower, so corner hits push unbraced cargo instead of
behaving like hard rebounds. Carpet rolling resistance and wall enforcement
remain. Robot/cargo interaction is a rigid-body approximation, not a flexible
ball deformation model.

Validation: 253 automated checks passed, including transfer endpoints across
all archetypes, floor clearance, first-person visibility, slow climb stages,
manual L2/L3 releases, and rotational cargo pushes at 30/60/120 Hz. Existing
wall, wing, feeder, roof, HAB scoring, and replay tests pass. Browser checked
setup labels, station/floor transfers, real Sandstorm held pieces, corner
pushes, and the buddy lift/traverse/finish with the actual engine and renderer.
A temporary QA fixture was removed before publication. See research/v0933.


## v0.9.34 — physical cargo-ship bay scoring

Cargo-ship scoring now uses a shared compartment-volume sensor for loose cargo
and ballistic shots. A ball fully inside the lower retained compartment can
score without having crossed the previous narrow upper-entry gate. The actual
occupied bay determines the alliance and score, including when intended or
entered-port metadata is missing or stale. Fitted hatches and compartment floors
also retain ballistic cargo physically before the occupancy sensor resolves it.

Occupied bays and physically pending cargo reserve one scoring slot; repeated
physics updates or competing balls cannot add duplicate points. Outside balls,
roof contacts, divider overlaps and high rim contacts do not count as retained
cargo. NULL hatches and displayed preset cargo still start at zero. Unsecured
cargo rolls out after Sandstorm, and existing Sandstorm spill scoring is kept.

Validation: 260 automated tests passed. New regressions cover all sixteen
compartments, an exact 2-cargo/6-point state with a third unregistered cargo
correcting to 3 cargo/9 points, incorrect shot metadata, duplicate cargo,
opposing-alliance bays, preset pieces, uncovered rollouts, and replay state.
Existing elevated shots and no-premature-miss feedback remain covered. Browser
verified the real engine/renderer correcting the three-cargo scenario; the
labeled temporary regression harness was removed before packaging. Proof and a
compact reproducible replay are in research/v0934.
