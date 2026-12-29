//! The ALSA sequencer (needs alsa-lib 1.2.10 and Linux 6.5 for MIDI 2.0; without them `run` fails and the application uses Web MIDI).
use crate::text::{address, hex, json, packet_words, sysex_packets, unhex, Sysex};
use std::collections::{HashMap, HashSet};
use std::ffi::{c_char, c_int, c_long, c_short, c_uint, c_void, CStr, CString};
use std::io::Write;
use std::time::Duration;

type P = *mut c_void;
extern "C" {
    fn dlopen(name: *const c_char, flags: c_int) -> P;
    fn dlsym(lib: P, name: *const c_char) -> P;
    fn poll(fds: *mut PollFd, n: std::ffi::c_ulong, ms: c_int) -> c_int;
    fn read(fd: c_int, buf: P, n: usize) -> isize;
}
#[repr(C)]
#[derive(Clone, Copy)]
struct PollFd {
    fd: c_int,
    events: c_short,
    revents: c_short,
}
/// snd_seq_ump_event_t; a MIDI 1.0 event is the same with 12 bytes of data.
#[repr(C)]
#[derive(Clone, Copy, Default)]
struct Event {
    kind: u8,
    flags: u8,
    tag: u8,
    queue: u8,
    time: [u32; 2],
    source: [u8; 2],
    dest: [u8; 2],
    data: [u32; 4],
}
const _: () = assert!(std::mem::size_of::<Event>() == 32);
const DIRECT: u8 = 253;
const IS_UMP: u8 = 1 << 5;
const SYSEX: u8 = 130;
const CAP_IN: c_uint = 1 | 1 << 5; // we may read it, and subscribe to it
const CAP_OUT: c_uint = 1 << 1 | 1 << 6;
const NO_EXPORT: c_uint = 1 << 7;
const INACTIVE: c_uint = 1 << 8;
const ENDPOINT: c_uint = 1 << 9;

macro_rules! lib {
    ($($n:ident($($t:ty),*) $(-> $r:ty)?;)*) => {
        #[allow(non_snake_case)]
        struct Lib { $($n: unsafe extern "C" fn($($t),*) $(-> $r)?,)* }
        impl Lib {
            fn load() -> Result<Lib, String> {
                unsafe {
                    let so = dlopen(c"libasound.so.2".as_ptr(), 2);
                    if so.is_null() { return Err("libasound is not there".into()); }
                    Ok(Lib { $($n: {
                        let f = dlsym(so, concat!(stringify!($n), "\0").as_ptr().cast());
                        if f.is_null() { return Err(concat!("libasound is too old: no ", stringify!($n)).into()); }
                        std::mem::transmute::<P, unsafe extern "C" fn($($t),*) $(-> $r)?>(f)
                    },)* })
                }
            }
        }
    };
}
lib! {
    snd_seq_open(*mut P, *const c_char, c_int, c_int) -> c_int;
    snd_seq_client_id(P) -> c_int;
    snd_seq_set_client_name(P, *const c_char) -> c_int;
    snd_seq_set_client_midi_version(P, c_int) -> c_int;
    snd_seq_set_client_ump_conversion(P, c_int) -> c_int;
    snd_seq_set_client_pool_input(P, usize) -> c_int;
    snd_seq_set_client_pool_output(P, usize) -> c_int;
    snd_seq_create_simple_port(P, *const c_char, c_uint, c_uint) -> c_int;
    snd_seq_create_ump_endpoint(P, P, c_uint) -> c_int;
    snd_ump_endpoint_info_malloc(*mut P) -> c_int;
    snd_ump_endpoint_info_set_name(P, *const c_char);
    snd_ump_endpoint_info_set_product_id(P, *const c_char);
    snd_ump_endpoint_info_set_manufacturer_id(P, c_uint);
    snd_ump_endpoint_info_set_protocol_caps(P, c_uint);
    snd_ump_endpoint_info_set_protocol(P, c_uint);
    snd_ump_endpoint_info_set_num_blocks(P, c_uint);
    snd_seq_create_ump_block(P, c_int, P) -> c_int;
    snd_ump_block_info_malloc(*mut P) -> c_int;
    snd_ump_block_info_set_name(P, *const c_char);
    snd_ump_block_info_set_direction(P, c_uint);
    snd_ump_block_info_set_first_group(P, c_uint);
    snd_ump_block_info_set_num_groups(P, c_uint);
    snd_ump_block_info_set_active(P, c_uint);
    snd_ump_block_info_set_ui_hint(P, c_uint);
    snd_ump_block_info_set_midi_ci_version(P, c_uint);
    snd_seq_connect_from(P, c_int, c_int, c_int) -> c_int;
    snd_seq_disconnect_from(P, c_int, c_int, c_int) -> c_int;
    snd_seq_connect_to(P, c_int, c_int, c_int) -> c_int;
    snd_seq_poll_descriptors(P, *mut PollFd, c_uint, c_short) -> c_int;
    snd_seq_event_input_pending(P, c_int) -> c_int;
    snd_seq_ump_event_input(P, *mut *mut Event) -> c_int;
    snd_seq_event_input(P, *mut *mut Event) -> c_int;
    snd_seq_ump_event_output_direct(P, *mut Event) -> c_int;
    snd_seq_event_output_direct(P, *mut Event) -> c_int;
    snd_seq_client_info_malloc(*mut P) -> c_int;
    snd_seq_client_info_set_client(P, c_int);
    snd_seq_client_info_get_client(P) -> c_int;
    snd_seq_client_info_get_name(P) -> *const c_char;
    snd_seq_client_info_get_midi_version(P) -> c_int;
    snd_seq_query_next_client(P, P) -> c_int;
    snd_seq_port_info_malloc(*mut P) -> c_int;
    snd_seq_port_info_set_client(P, c_int);
    snd_seq_port_info_set_port(P, c_int);
    snd_seq_port_info_get_port(P) -> c_int;
    snd_seq_port_info_get_name(P) -> *const c_char;
    snd_seq_port_info_get_capability(P) -> c_uint;
    snd_seq_query_next_port(P, P) -> c_int;
    snd_midi_event_new(usize, *mut P) -> c_int;
    snd_midi_event_no_status(P, c_int);
    snd_midi_event_reset_encode(P);
    snd_midi_event_reset_decode(P);
    snd_midi_event_encode(P, *const u8, c_long, *mut Event) -> c_long;
    snd_midi_event_decode(P, *mut u8, c_long, *const Event) -> c_long;
}

type Addr = (u8, u8);
struct Port {
    name: String,
    input: bool,
    output: bool,
    midi2: bool,
}
struct Midi {
    a: Lib,
    seq: P,
    me: u8,
    port: c_int,
    legacy: bool,
    only: Option<String>,
    ports: HashMap<Addr, Port>,
    /// Asked to listen (kept when it is unplugged for a moment), and what is connected.
    heard: HashSet<Addr>,
    fed: HashSet<Addr>,
    sysex: HashMap<(Addr, u8), Sysex>,
    client: P,
    info: P,
    coder: P,
    said: String,
    sent: u32,
}

fn owned(s: *const c_char) -> String {
    if s.is_null() { String::new() } else { unsafe { CStr::from_ptr(s) }.to_string_lossy().trim().to_owned() }
}
fn say(line: &str) {
    let mut o = std::io::stdout().lock();
    if o.write_all(line.as_bytes()).and_then(|_| o.write_all(b"\n")).and_then(|_| o.flush()).is_err() {
        std::process::exit(0); // the application is gone
    }
}

pub fn run(name: &str, only: Option<String>, legacy: bool) -> Result<(), String> {
    let a = Lib::load()?;
    let ok = |n: c_int, what: &str| if n < 0 { Err(format!("{what} failed ({n})")) } else { Ok(n) };
    let cname = CString::new(name).map_err(|_| "bad name")?;
    let mut m = unsafe {
        let new = |f: unsafe extern "C" fn(*mut P) -> c_int| {
            let mut p: P = std::ptr::null_mut();
            f(&mut p);
            p
        };
        let mut seq: P = std::ptr::null_mut();
        ok((a.snd_seq_open)(&mut seq, c"default".as_ptr(), 3, 0), "opening the sequencer")?;
        (a.snd_seq_set_client_name)(seq, cname.as_ptr());
        let mut port = 0;
        if legacy {
            port = ok((a.snd_seq_create_simple_port)(seq, cname.as_ptr(), CAP_IN | CAP_OUT | 1 << 4, 1 << 1 | 1 << 20), "making a port")?;
        } else {
            ok((a.snd_seq_set_client_midi_version)(seq, 2), "MIDI 2.0")?;
            let ep = new(a.snd_ump_endpoint_info_malloc);
            (a.snd_ump_endpoint_info_set_name)(ep, cname.as_ptr());
            (a.snd_ump_endpoint_info_set_product_id)(ep, c"free-web-music".as_ptr());
            (a.snd_ump_endpoint_info_set_manufacturer_id)(ep, 0x7d_0000); // non-commercial, as in MIDI-CI
            (a.snd_ump_endpoint_info_set_protocol_caps)(ep, 0x300);
            (a.snd_ump_endpoint_info_set_protocol)(ep, 0x200);
            (a.snd_ump_endpoint_info_set_num_blocks)(ep, 1);
            ok((a.snd_seq_create_ump_endpoint)(seq, ep, 1), "making the MIDI 2.0 endpoint")?;
            let b = new(a.snd_ump_block_info_malloc);
            (a.snd_ump_block_info_set_name)(b, c"Studio".as_ptr());
            (a.snd_ump_block_info_set_direction)(b, 3);
            (a.snd_ump_block_info_set_first_group)(b, 0);
            (a.snd_ump_block_info_set_num_groups)(b, 1);
            (a.snd_ump_block_info_set_active)(b, 1);
            (a.snd_ump_block_info_set_ui_hint)(b, 3);
            (a.snd_ump_block_info_set_midi_ci_version)(b, 2);
            ok((a.snd_seq_create_ump_block)(seq, 0, b), "making the MIDI 2.0 block")?;
            // every device in its own words: no translating of MIDI 1.0 on the way in
            ok((a.snd_seq_set_client_ump_conversion)(seq, 0), "raw messages")?;
        }
        (a.snd_seq_set_client_pool_input)(seq, 2000);
        (a.snd_seq_set_client_pool_output)(seq, 2000);
        let mut coder: P = std::ptr::null_mut();
        ok((a.snd_midi_event_new)(1 << 16, &mut coder), "the MIDI coder")?;
        (a.snd_midi_event_no_status)(coder, 1);
        ok((a.snd_seq_connect_from)(seq, port, 0, 1), "hearing about devices")?; // System: Announce
        let (client, info) = (new(a.snd_seq_client_info_malloc), new(a.snd_seq_port_info_malloc));
        let me = (a.snd_seq_client_id)(seq) as u8;
        Midi { a, seq, me, port, legacy, only, ports: HashMap::new(), heard: HashSet::new(), fed: HashSet::new(), sysex: HashMap::new(), client, info, coder, said: String::new(), sent: 0 }
    };
    m.look();
    m.serve();
    Ok(())
}

impl Midi {
    /// Our side of the cable: the MIDI 2.0 endpoint (port 0), or for a MIDI 1.0 device the endpoint's group 1 (port 1).
    fn mine(&self, to: Addr) -> c_int {
        if self.legacy || self.ports.get(&to).is_some_and(|p| p.midi2) { self.port } else { self.port + 1 }
    }
    /// What is plugged in now; said only when it changed.
    fn look(&mut self) {
        let a = &self.a;
        let mut found = HashMap::new();
        unsafe {
            (a.snd_seq_client_info_set_client)(self.client, -1);
            while (a.snd_seq_query_next_client)(self.seq, self.client) >= 0 {
                let c = (a.snd_seq_client_info_get_client)(self.client);
                if c == 0 || c == self.me as c_int {
                    continue;
                }
                let device = owned((a.snd_seq_client_info_get_name)(self.client));
                if self.only.as_ref().is_some_and(|o| !device.starts_with(o.as_str())) {
                    continue;
                }
                let midi2 = !self.legacy && (a.snd_seq_client_info_get_midi_version)(self.client) > 0;
                let mut all = vec![];
                (a.snd_seq_port_info_set_client)(self.info, c);
                (a.snd_seq_port_info_set_port)(self.info, -1);
                while (a.snd_seq_query_next_port)(self.seq, self.info) >= 0 {
                    let caps = (a.snd_seq_port_info_get_capability)(self.info);
                    let (input, output) = (caps & CAP_IN == CAP_IN, caps & CAP_OUT == CAP_OUT);
                    if caps & (NO_EXPORT | INACTIVE) != 0 || !(input || output) {
                        continue;
                    }
                    let port = owned((a.snd_seq_port_info_get_name)(self.info));
                    let whole = midi2 && caps & ENDPOINT != 0;
                    let name = if whole { device.clone() } else if port.starts_with(&device) { port } else { format!("{device} {port}") };
                    all.push((whole, (c as u8, (a.snd_seq_port_info_get_port)(self.info) as u8), Port { name, input, output, midi2 }));
                }
                // a MIDI 2.0 device: its endpoint carries every group, so the per-group ports would be the same again
                let whole = all.iter().any(|p| p.0);
                found.extend(all.into_iter().filter(|p| p.0 || !whole).map(|(_, at, p)| (at, p)));
            }
        }
        self.fed.retain(|x| found.contains_key(x));
        self.sysex.retain(|(x, _), _| found.contains_key(x));
        self.ports = found;
        for &at in &self.heard {
            if self.ports.get(&at).is_some_and(|p| p.input) {
                unsafe { (self.a.snd_seq_connect_from)(self.seq, self.mine(at), at.0 as c_int, at.1 as c_int) }; // already there: refused, fine
            }
        }
        let mut list: Vec<_> = self.ports.iter().collect();
        list.sort_by_key(|x| *x.0);
        let rows: Vec<_> = list.iter().map(|(at, p)| format!("{{\"id\":\"{}:{}\",\"name\":{},\"in\":{},\"out\":{},\"midi2\":{}}}", at.0, at.1, json(&p.name), p.input, p.output, p.midi2)).collect();
        let line = format!("ports [{}]", rows.join(","));
        if line != self.said {
            say(&line);
            self.said = line;
        }
    }

    fn serve(&mut self) {
        let mut fds = [PollFd { fd: 0, events: 1, revents: 0 }; 2];
        unsafe { (self.a.snd_seq_poll_descriptors)(self.seq, &mut fds[1], 1, 1) };
        let mut buf = vec![0u8; 1 << 16];
        let mut rest: Vec<u8> = vec![];
        loop {
            if unsafe { poll(fds.as_mut_ptr(), 2, -1) } < 0 {
                continue; // a signal
            }
            if fds[1].revents != 0 {
                self.hear();
            }
            if fds[0].revents != 0 {
                let n = unsafe { read(0, buf.as_mut_ptr().cast(), buf.len()) };
                if n <= 0 {
                    return;
                }
                rest.extend_from_slice(&buf[..n as usize]);
                while let Some(i) = rest.iter().position(|b| *b == b'\n') {
                    let line: Vec<u8> = rest.drain(..=i).collect();
                    self.told(String::from_utf8_lossy(&line).trim());
                }
            }
        }
    }

    // ---- in ----
    fn hear(&mut self) {
        let mut changed = false;
        while unsafe { (self.a.snd_seq_event_input_pending)(self.seq, 1) } > 0 {
            let mut e: *mut Event = std::ptr::null_mut();
            let read = if self.legacy { self.a.snd_seq_event_input } else { self.a.snd_seq_ump_event_input };
            let n = unsafe { read(self.seq, &mut e) };
            if n == -28 {
                continue; // some were lost (too many at once); the rest is still there
            }
            if n < 0 || e.is_null() {
                eprintln!("reading failed ({n})");
                break;
            }
            let (kind, flags, source) = unsafe { ((*e).kind, (*e).flags, (*e).source) };
            let from = (source[0], source[1]);
            if source == [0, 1] {
                changed |= (60..=69).contains(&kind) && kind != 66 && kind != 67;
            } else if !self.heard.contains(&from) || !self.ports.contains_key(&from) {
                // not asked for
            } else if flags & IS_UMP != 0 {
                let w = unsafe { (*e).data };
                let n = packet_words(w[0]);
                if w[0] >> 28 == 3 {
                    let group = (w[0] >> 24 & 15) as u8;
                    if let Some(b) = self.sysex.entry((from, group)).or_default().packet([w[0], w[1]]) {
                        say(&format!("b {}:{} {}", from.0, from.1, hex(&b)));
                    }
                } else if w[0] >> 28 == 2 || w[0] >> 28 == 4 {
                    let words: String = w[..n].iter().map(|x| format!("{x:08x}")).collect();
                    say(&format!("u {}:{} {words}", from.0, from.1));
                }
            } else {
                self.bytes_in(from, kind, e);
            }
        }
        if changed {
            self.look();
        }
    }
    fn bytes_in(&mut self, from: Addr, kind: u8, e: *const Event) {
        let mut b = vec![0u8; 1 << 12];
        if kind == SYSEX {
            // packed { u32 length; void *data }
            let (len, at) = unsafe {
                let d = (&raw const (*e).data).cast::<u8>();
                (d.cast::<u32>().read_unaligned() as usize, d.add(4).cast::<*const u8>().read_unaligned())
            };
            let part = unsafe { std::slice::from_raw_parts(at, len) };
            if let Some(m) = self.sysex.entry((from, 0)).or_default().bytes(part) {
                say(&format!("b {}:{} {}", from.0, from.1, hex(&m)));
            }
            return;
        }
        let n = unsafe {
            (self.a.snd_midi_event_reset_decode)(self.coder);
            (self.a.snd_midi_event_decode)(self.coder, b.as_mut_ptr(), b.len() as c_long, e)
        };
        if n <= 0 {
            return; // not a MIDI message
        }
        b.truncate(n as usize);
        // one event can be several messages (an NRPN is four Control Changes)
        for m in b.chunk_by(|_, next| *next < 0x80) {
            if m[0] < 0xf0 {
                say(&format!("b {}:{} {}", from.0, from.1, hex(m)));
            }
        }
    }

    // ---- out ----
    fn told(&mut self, line: &str) {
        let mut w = line.split(' ');
        let (Some(what), Some(at), Some(rest)) = (w.next(), w.next().and_then(address), w.next()) else { return };
        let (c, p) = (at.0 as c_int, at.1 as c_int);
        match what {
            "listen" if rest == "1" => {
                self.heard.insert(at);
                if self.ports.get(&at).is_some_and(|p| p.input) {
                    let n = unsafe { (self.a.snd_seq_connect_from)(self.seq, self.mine(at), c, p) };
                    if n < 0 && n != -16 {
                        eprintln!("cannot listen to {c}:{p} ({n})");
                    }
                }
            }
            "listen" => {
                if self.heard.remove(&at) {
                    unsafe { (self.a.snd_seq_disconnect_from)(self.seq, self.mine(at), c, p) };
                }
            }
            "b" | "u" => {
                let (Some(port), Some(data)) = (self.ports.get(&at), unhex(rest)) else { return };
                if !port.output {
                    return;
                }
                let midi2 = port.midi2;
                if self.fed.insert(at) {
                    unsafe { (self.a.snd_seq_connect_to)(self.seq, self.mine(at), c, p) }; // opens the device
                }
                if what == "u" {
                    let words: Vec<u32> = data.chunks_exact(4).map(|x| u32::from_be_bytes([x[0], x[1], x[2], x[3]])).collect();
                    if midi2 && words.first().is_some_and(|f| packet_words(*f) == words.len()) {
                        self.packet(at, &words);
                    }
                } else if midi2 && data[0] == 0xf0 {
                    for x in sysex_packets(&data) {
                        self.packet(at, &x);
                    }
                } else if !midi2 {
                    self.bytes_out(at, &data);
                }
            }
            _ => {}
        }
    }
    fn packet(&mut self, to: Addr, words: &[u32]) {
        let mut e = Event { flags: IS_UMP, queue: DIRECT, source: [self.me, self.mine(to) as u8], dest: [to.0, to.1], ..Event::default() };
        e.data[..words.len()].copy_from_slice(words);
        let n = unsafe { (self.a.snd_seq_ump_event_output_direct)(self.seq, &mut e) };
        self.after(n);
    }
    fn bytes_out(&mut self, to: Addr, b: &[u8]) {
        let mut e = Event::default();
        unsafe { (self.a.snd_midi_event_reset_encode)(self.coder) };
        let used = unsafe { (self.a.snd_midi_event_encode)(self.coder, b.as_ptr(), b.len() as c_long, &mut e) };
        if used != b.len() as c_long || e.kind == 255 {
            return; // not one whole message
        }
        e.queue = DIRECT;
        e.source = [self.me, self.mine(to) as u8];
        e.dest = [to.0, to.1];
        let n = unsafe { (self.a.snd_seq_event_output_direct)(self.seq, &mut e) };
        self.after(n);
    }
    /// A whole song's values are thousands of messages: a short breath now and then, so the other side's queue does not overflow.
    fn after(&mut self, n: c_int) {
        if n < 0 {
            eprintln!("sending failed ({n})");
        }
        self.sent += 1;
        if self.sent % 64 == 0 {
            std::thread::sleep(Duration::from_millis(1));
        }
    }
}
