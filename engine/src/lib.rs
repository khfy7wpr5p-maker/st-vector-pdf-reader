//! One input and output buffer per isolated worker. No system capabilities are imported.
use std::cell::RefCell;

const INPUT_LIMIT: usize = 12 * 1024 * 1024;
const OUTPUT_LIMIT: usize = 24 * 1024 * 1024;
thread_local! {
    static BUFFER: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

// JS writes exactly len bytes into the returned region before read_score.
#[no_mangle]
pub extern "C" fn prepare(len: usize) -> *mut u8 {
    BUFFER.with(|slot| {
        let mut buf = slot.borrow_mut();
        buf.clear();
        if !(1..=INPUT_LIMIT).contains(&len) {
            return std::ptr::null_mut();
        }
        buf.resize(len, 0);
        buf.as_mut_ptr()
    })
}

// Geometry is optional. Keep the previous response shape if that alone fits.
fn bounded_json(review: String, reading: impl FnOnce() -> String, limit: usize) -> Option<String> {
    if review.len() <= limit {
        return Some(review);
    }
    drop(review);
    let basic = reading();
    (basic.len() <= limit).then_some(basic)
}

#[no_mangle]
pub extern "C" fn read_score() -> usize {
    BUFFER.with(|slot| {
        let mut buf = slot.borrow_mut();
        let result = if buf.starts_with(b"%PDF-") {
            fm_vector::read_pdf_review(&buf).ok().and_then(|mut review| {
                // One pass for both the musical reading and the source coordinates.
                // Keep doubts but leave editing alternatives out of the bounded reply.
                review.latent.clear();
                for question in &mut review.questions {
                    question.choices.clear();
                    question.draft.clear();
                }
                bounded_json(
                    review.to_json(),
                    || fm_vector::reading_json(&review.reading),
                    OUTPUT_LIMIT,
                )
            })
        } else {
            None
        };
        *buf = result.unwrap_or_default().into_bytes();
        buf.len()
    })
}

#[no_mangle]
pub extern "C" fn output() -> *const u8 {
    BUFFER.with(|slot| slot.borrow().as_ptr())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn layout_never_displaces_a_reading_that_fits() {
        assert_eq!(bounded_json("abc".into(), || panic!(), 3).as_deref(), Some("abc"));
        assert_eq!(bounded_json("abcd".into(), || "abc".into(), 3).as_deref(), Some("abc"));
        assert_eq!(bounded_json("abç".into(), || "abç".into(), 3), None);
    }

    #[test]
    fn reject_invalid_sizes_and_truncated_pdf() {
        assert!(prepare(0).is_null());
        assert!(prepare(INPUT_LIMIT + 1).is_null());
        assert!(!prepare(8).is_null());
        BUFFER.with(|slot| slot.borrow_mut().copy_from_slice(b"%PDF-1.4"));
        assert_eq!(read_score(), 0);
        assert_eq!(read_score(), 0);
    }
}
