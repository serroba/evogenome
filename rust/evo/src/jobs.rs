//! Doing a list of jobs on several threads at once, reporting each as it finishes.

use std::io;
use std::sync::{mpsc, Mutex};
use std::thread;

/// Runs `work` on every item, `jobs` at a time, in the order given, and calls `done` on the calling thread as
/// each one finishes. Every item is worked on even if `done` fails; the first failure of `done` is returned.
pub(crate) fn parallel<T: Send, R: Send>(
    items: Vec<T>,
    jobs: usize,
    work: impl Fn(&T) -> R + Sync,
    mut done: impl FnMut(T, R) -> io::Result<()>,
) -> io::Result<()> {
    let mut items = items;
    items.reverse(); // taken from the end
    let queue = Mutex::new(items);
    let next = || queue.lock().expect("queue").pop(); // the lock is let go before the work starts
    let (tx, rx) = mpsc::channel();
    thread::scope(|s| {
        for _ in 0..jobs.max(1) {
            let (tx, next, work) = (tx.clone(), &next, &work);
            s.spawn(move || {
                while let Some(item) = next() {
                    let r = work(&item);
                    if tx.send((item, r)).is_err() {
                        break;
                    }
                }
            });
        }
        drop(tx);
        let mut result = Ok(());
        for (item, r) in rx {
            let d = done(item, r);
            if result.is_ok() {
                result = d;
            }
        }
        result
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::time::Duration;

    #[test]
    fn runs_every_item_side_by_side() {
        let (running, most) = (AtomicUsize::new(0), AtomicUsize::new(0));
        let mut seen = Vec::new();
        let r = parallel(
            (0..8).collect(),
            4,
            |&i: &i32| {
                let now = running.fetch_add(1, Ordering::SeqCst) + 1;
                most.fetch_max(now, Ordering::SeqCst);
                thread::sleep(Duration::from_millis(30));
                running.fetch_sub(1, Ordering::SeqCst);
                i * 10
            },
            |i, r| {
                seen.push((i, r));
                if i == 3 {
                    Err(io::Error::other("three"))
                } else {
                    Ok(())
                }
            },
        );
        assert_eq!(r.unwrap_err().to_string(), "three");
        seen.sort_unstable();
        assert_eq!(seen, (0..8).map(|i| (i, i * 10)).collect::<Vec<_>>(), "every item, even after a failure");
        assert!(most.load(Ordering::SeqCst) > 1, "more than one at a time");
        assert!(parallel(Vec::<i32>::new(), 0, |_| (), |_, _| Ok(())).is_ok());
    }
}
