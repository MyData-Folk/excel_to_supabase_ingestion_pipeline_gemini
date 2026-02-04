const fs = require('fs');
const path = require('path');

const files = process.argv.length > 2
    ? process.argv.slice(2)
    : [
        'analysis_planning.log',
        'analysis_booking_export.log',
        'analysis_events.log',
        'analysis_booking_lowest.log' // Might not exist
    ];

files.forEach(file => {
    const p = path.resolve(__dirname, file);
    if (fs.existsSync(p)) {
        console.log(`\n--- CONTENT OF ${file} ---`);
        try {
            // Try reading as utf8 first
            let content = fs.readFileSync(p, 'utf8');
            // Check if it looks like garbage (e.g. many null bytes or replacement chars)
            if (content.includes('\0') || content.includes('')) {
                console.log('(UTF-8 decode suspicious, trying UTF-16LE)');
                content = fs.readFileSync(p, 'utf16le');
            }
            console.log(content);
        } catch (e) {
            console.error(`Error reading ${file}: ${e.message}`);
        }
    } else {
        console.log(`\n--- ${file} does not exist ---`);
    }
});
