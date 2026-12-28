//! Hex, addresses, and SysEx in packets. No system calls, so it can be tested anywhere.

pub fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}
pub fn unhex(s: &str) -> Option<Vec<u8>> {
    if s.is_empty() || s.len() % 2 != 0 || !s.is_ascii() {
        return None;
    }
    (0..s.len()).step_by(2).map(|i| u8::from_str_radix(&s[i..i + 2], 16).ok()).collect()
}
/// "24:0"
pub fn address(s: &str) -> Option<(u8, u8)> {
    let (c, p) = s.split_once(':')?;
    Some((c.parse().ok()?, p.parse().ok()?))
}
pub fn json(s: &str) -> String {
    let mut o = String::from("\"");
    for c in s.chars() {
        match c {
            '"' | '\\' => o.extend(['\\', c]),
            c if (c as u32) < 32 || c == '\u{7f}' => o.push(' '),
            c => o.push(c),
        }
    }
    o + "\""
}
/// Words in a packet, by its message type.
pub fn packet_words(first: u32) -> usize {
    [1, 1, 1, 2, 2, 4, 1, 1, 2, 2, 2, 3, 3, 4, 4, 4][(first >> 28) as usize]
}
/// F0 … F7 as 7-bit SysEx packets (message type 3): up to six bytes each, without the F0 and F7.
pub fn sysex_packets(b: &[u8]) -> Vec<[u32; 2]> {
    let body: &[u8] = b.strip_prefix(&[0xf0]).unwrap_or(b);
    let body = body.strip_suffix(&[0xf7]).unwrap_or(body);
    let n = body.len().div_ceil(6).max(1);
    (0..n)
        .map(|i| {
            let part = &body[i * 6..body.len().min(i * 6 + 6)];
            let status = if n == 1 { 0 } else if i == 0 { 1 } else if i == n - 1 { 3 } else { 2 };
            let mut d = [0u8; 6];
            d[..part.len()].copy_from_slice(part);
            [0x3000_0000 | status << 20 | (part.len() as u32) << 16 | (d[0] as u32) << 8 | d[1] as u32, u32::from_be_bytes([d[2], d[3], d[4], d[5]])]
        })
        .collect()
}
/// SysEx longer than this is not for us.
const LIMIT: usize = 1 << 20;
/// Puts one sender's SysEx together again, from packets or from pieces of bytes.
#[derive(Default)]
pub struct Sysex(Vec<u8>);
impl Sysex {
    pub fn packet(&mut self, w: [u32; 2]) -> Option<Vec<u8>> {
        let status = w[0] >> 20 & 15;
        let n = (w[0] >> 16 & 15).min(6) as usize;
        let r = w[1].to_be_bytes();
        let d = [(w[0] >> 8) as u8, w[0] as u8, r[0], r[1], r[2], r[3]];
        if status < 2 {
            self.0 = vec![0xf0];
        } else if self.0.is_empty() {
            return None; // we missed its start
        }
        self.0.extend(d[..n].iter().map(|x| x & 127));
        if status == 0 || status == 3 {
            self.0.push(0xf7);
            return Some(std::mem::take(&mut self.0));
        }
        self.trim()
    }
    pub fn bytes(&mut self, b: &[u8]) -> Option<Vec<u8>> {
        if b.first() == Some(&0xf0) {
            self.0.clear();
        } else if self.0.is_empty() {
            return None;
        }
        self.0.extend_from_slice(b);
        if b.last() == Some(&0xf7) {
            return Some(std::mem::take(&mut self.0));
        }
        self.trim()
    }
    fn trim(&mut self) -> Option<Vec<u8>> {
        if self.0.len() > LIMIT {
            self.0 = vec![];
        }
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn sysex_survives_packets_of_every_length() {
        for n in 0..40u8 {
            let mut m = vec![0xf0];
            m.extend(0..n);
            m.push(0xf7);
            let mut s = Sysex::default();
            let packets = sysex_packets(&m);
            let out: Vec<_> = packets.iter().filter_map(|p| s.packet(*p)).collect();
            assert_eq!(out, vec![m]);
        }
        // the standard's own shape: complete, 5 bytes
        assert_eq!(sysex_packets(&[0xf0, 0x7e, 0x7f, 0x06, 0x01, 0x55, 0xf7]), vec![[0x3005_7e7f, 0x0601_5500]]);
    }
    #[test]
    fn sysex_in_pieces_and_a_missed_start() {
        let mut s = Sysex::default();
        assert_eq!(s.bytes(&[1, 2, 0xf7]), None);
        assert_eq!(s.bytes(&[0xf0, 1]), None);
        assert_eq!(s.bytes(&[2]), None);
        assert_eq!(s.bytes(&[3, 0xf7]), Some(vec![0xf0, 1, 2, 3, 0xf7]));
        assert_eq!(s.packet([0x3032_0102, 0]), None);
    }
    #[test]
    fn lines() {
        assert_eq!(unhex("b0407f"), Some(vec![0xb0, 0x40, 0x7f]));
        assert_eq!((unhex("b04"), unhex("zz"), unhex("")), (None, None, None));
        assert_eq!(address("24:0"), Some((24, 0)));
        assert_eq!((address("24"), address("999:0")), (None, None));
        assert_eq!(json("a\"b\\\n"), "\"a\\\"b\\\\ \"");
    }
}
