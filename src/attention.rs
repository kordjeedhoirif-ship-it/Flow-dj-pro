use wasm_bindgen::prelude::*;

fn field(dst: &mut Vec<u8>, id: u8, bytes: &[u8]) {
    dst.push(id * 8 + 2);
    let mut n = bytes.len();
    while n >= 128 {
        dst.push((n as u8) | 128);
        n >>= 7;
    }
    dst.push(n as u8);
    dst.extend_from_slice(bytes);
}

fn node(graph: &mut Vec<u8>, op: &str, inputs: &[&str], outputs: &[&str], axis: Option<u8>) {
    let mut n = Vec::new();
    for x in inputs { field(&mut n, 1, x.as_bytes()); }
    for y in outputs { field(&mut n, 2, y.as_bytes()); }
    field(&mut n, 4, op.as_bytes());
    if let Some(a) = axis {
        let mut attr = Vec::new();
        field(&mut attr, 1, b"axis");
        attr.extend_from_slice(&[24, a, 160, 1, 2]);
        field(&mut n, 5, &attr);
    }
    field(graph, 1, &n);
}

#[wasm_bindgen]
pub fn ht_attention(q: &str, k: &str, v: &str, result: &str) -> Vec<u8> {
    let count = if q.contains("layers_t.") { 7 } else { 14 };
    let names: Vec<_> = (0..count).map(|i| format!("{result}q{i}")).collect();
    let mut graph = Vec::new();
    node(&mut graph, "Split", &[q], &names.iter().map(String::as_str).collect::<Vec<_>>(), Some(2));
    let mut outputs = Vec::new();
    for name in &names {
        let s = format!("{name}s");
        let p = format!("{name}p");
        let out = format!("{name}o");
        node(&mut graph, "MatMul", &[name, k], &[&s], None);
        node(&mut graph, "Softmax", &[&s], &[&p], Some(3));
        node(&mut graph, "MatMul", &[&p, v], &[&out], None);
        outputs.push(out);
    }
    node(&mut graph, "Concat", &outputs.iter().map(String::as_str).collect::<Vec<_>>(), &[result], Some(2));
    graph
}

// Compact the three predicted stereo channels. The mix supplies the residual.
#[wasm_bindgen]
pub fn ht_quantize(samples: &[f32], gain: f32) -> Vec<i16> {
    samples.iter().map(|x| (x * gain).round() as i16).collect()
}

#[test]
fn attention_rows_and_pcm() {
    for (q, count) in [("layers.0",14), ("layers_t.0",7)] {
        let graph=ht_attention(q,"k","v","output");
        assert_eq!(graph.windows(7).filter(|w| *w==b"Softmax").count(),count);
    }
    assert_eq!(ht_quantize(&[-1.,0.,1.],32767.),[-32767,0,32767]);
}
