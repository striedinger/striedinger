use anyhow::{Result, ensure};
use std::io::{BufRead, Write};

pub fn choose(
    labels: &[String],
    input: &mut impl BufRead,
    output: &mut impl Write,
) -> Result<Option<usize>> {
    ensure!(!labels.is_empty(), "No choices available");
    for (index, label) in labels.iter().enumerate() {
        writeln!(
            output,
            "{}) {}",
            index + 1,
            label
                .chars()
                .map(|c| if c.is_control() { ' ' } else { c })
                .collect::<String>()
        )?;
    }
    loop {
        write!(output, "Choose 1–{} (Enter to cancel): ", labels.len())?;
        output.flush()?;
        let mut line = String::new();
        input.read_line(&mut line)?;
        if line.trim().is_empty() {
            return Ok(None);
        }
        if let Ok(number) = line.trim().parse::<usize>()
            && (1..=labels.len()).contains(&number)
        {
            return Ok(Some(number - 1));
        }
        writeln!(output, "Enter one of the listed numbers.")?;
    }
}
