//! The system's MIDI for the application: a small program app/midi.mjs starts and talks to in lines of text.
//! Linux only: the ALSA sequencer, as a native MIDI 2.0 client. libasound is opened at run time, so building needs no
//! extra packages. MIDI 1.0 devices keep their own bytes; MIDI 2.0 devices get Universal MIDI Packets.
//!
//!   it says    ports [{"id":"24:0","name":"…","in":true,"out":true,"midi2":false}, …]   at the start and on every change
//!              b 24:0 b0407f         a whole MIDI 1.0 message, or a whole SysEx from any device
//!              u 130:0 40b04a0080000000   a MIDI 2.0 packet
//!   it's told  listen 24:0 1  ·  b 24:0 <hex>  ·  u 130:0 <hex>
//!   options    --name=<ours>   --only=<start of the names of the only devices it may see>   --legacy (be a MIDI 1.0 client: tests)
//! It ends when its input closes, so it never outlives the application.
#[cfg(target_os = "linux")]
mod alsa;
mod text;

#[cfg(target_os = "linux")]
fn main() {
    let arg = |k: &str| std::env::args().find_map(|a| a.strip_prefix(k).map(str::to_owned));
    let name = arg("--name=").unwrap_or_else(|| "free-web-music".into());
    if let Err(e) = alsa::run(&name, arg("--only="), std::env::args().any(|a| a == "--legacy")) {
        eprintln!("{e}");
        std::process::exit(1);
    }
}
#[cfg(not(target_os = "linux"))]
fn main() {
    eprintln!("Only on Linux for now");
    std::process::exit(1);
}
