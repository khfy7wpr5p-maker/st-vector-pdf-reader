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

#[no_mangle]
pub extern "C" fn read_score() -> usize {
    BUFFER.with(|slot| {
        let mut buf = slot.borrow_mut();
        let result = if buf.starts_with(b"%PDF-") {
            fm_vector::read_pdf_review(&buf).ok().map(|mut review| {
                // One pass for both the musical reading and the source coordinates.
                // Keep doubts but leave editing alternatives out of the bounded reply.
                review.latent.clear();
                for question in &mut review.questions {
                    question.choices.clear();
                    question.draft.clear();
                }
                review.to_json()
            })
        } else {
            None
        };
        *buf = result
            .filter(|s| s.len() <= OUTPUT_LIMIT)
            .unwrap_or_default()
            .into_bytes();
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
    fn reject_invalid_sizes_and_truncated_pdf() {
        assert!(prepare(0).is_null());
        assert!(prepare(INPUT_LIMIT + 1).is_null());
        assert!(!prepare(8).is_null());
        BUFFER.with(|slot| slot.borrow_mut().copy_from_slice(b"%PDF-1.4"));
        assert_eq!(read_score(), 0);
        assert_eq!(read_score(), 0);
    }
}
