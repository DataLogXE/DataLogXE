/*
DataLogXE - A simple and high performance data logger.
Copyright (C) 2026 datalogxe@gmail.com

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
GNU General Public License for more details.

You should have received a copy of the GNU General Public License
along with this program.  If not, see <http://www.gnu.org/licenses/>.
*/

using System.Text.RegularExpressions;
using DataLogLib.Models;

namespace DataLogLib.Common
{
    /// <summary>
    /// The rules of the value mapping tables. The UI maps the values it shows with the same rules
    /// (datalog-ui/src/valueMap.ts), keep both in sync.
    /// </summary>
    public static class ValueMapRules
    {
        public const int MaxMaps = 100;
        public const int MaxEntries = 64;
        public const int MaxNameLength = 100;
        public const int MaxDisplayLength = 100;

        private static readonly Regex ColorPattern = new("^#[0-9a-fA-F]{6}$", RegexOptions.CultureInvariant | RegexOptions.Compiled);

        public static bool IsSingle(ValueMapEntryModel entry) => entry.From == entry.To;

        /// <summary>
        /// Two entries overlap when they share more than an end: two ranges may meet in one value, and a single value
        /// may be the end of a range, but not lie inside one or exist twice.
        /// </summary>
        public static bool Overlap(ValueMapEntryModel a, ValueMapEntryModel b)
        {
            if (IsSingle(a) && IsSingle(b))
            {
                return a.From == b.From;
            }

            return a.From < b.To && b.From < a.To;
        }

        /// <summary>The name without blanks around it and the checked entries, or an <see cref="ArgumentException"/>.</summary>
        public static (string Name, List<ValueMapEntryModel> Entries) Validate(string name, IReadOnlyList<ValueMapEntryModel> entries)
        {
            name = (name ?? "").Trim();
            if (name.Length == 0)
            {
                throw new ArgumentException("Please enter a name.");
            }

            if (name.Length > MaxNameLength)
            {
                throw new ArgumentException($"The name can have at most {MaxNameLength} characters.");
            }

            entries ??= [];
            if (entries.Count > MaxEntries)
            {
                throw new ArgumentException($"A mapping table can have at most {MaxEntries} entries.");
            }

            var result = new List<ValueMapEntryModel>(entries.Count);
            for (var i = 0; i < entries.Count; i++)
            {
                var entry = entries[i];
                var row = $"Entry {i + 1}";
                if (entry == null || !double.IsFinite(entry.From) || !double.IsFinite(entry.To))
                {
                    throw new ArgumentException($"{row}: please enter a number as value.");
                }

                if (entry.From > entry.To)
                {
                    throw new ArgumentException($"{row}: the start of the range is above its end.");
                }

                var display = (entry.Display ?? "").Trim();
                if (display.Length == 0)
                {
                    throw new ArgumentException($"{row}: please enter a display value or text.");
                }

                if (display.Length > MaxDisplayLength)
                {
                    throw new ArgumentException($"{row}: the display text can have at most {MaxDisplayLength} characters.");
                }

                var color = (entry.Color ?? "").Trim();
                if (!ColorPattern.IsMatch(color))
                {
                    throw new ArgumentException($"{row}: the color must have the form #rrggbb.");
                }

                var checkedEntry = new ValueMapEntryModel
                {
                    From = entry.From,
                    To = entry.To,
                    Display = display,
                    Color = color.ToLowerInvariant()
                };
                for (var other = 0; other < result.Count; other++)
                {
                    if (Overlap(result[other], checkedEntry))
                    {
                        throw new ArgumentException($"{row} overlaps entry {other + 1}.");
                    }
                }

                result.Add(checkedEntry);
            }

            return (name, result);
        }

        /// <summary>
        /// The entry of a raw value, null when none fits. The archive holds 32-bit floats, so the limits are compared
        /// as such (0.1 fits the archived 0.1). Where entries meet in one value, a single value wins over a range and
        /// else the range that starts there.
        /// </summary>
        public static ValueMapEntryModel Resolve(IReadOnlyList<ValueMapEntryModel> entries, double value)
        {
            if (entries == null || double.IsNaN(value))
            {
                return null;
            }

            ValueMapEntryModel best = null;
            foreach (var entry in entries)
            {
                if (value < (float)entry.From || value > (float)entry.To)
                {
                    continue;
                }

                if (best == null
                    || (IsSingle(entry) && !IsSingle(best))
                    || (IsSingle(entry) == IsSingle(best) && entry.From > best.From))
                {
                    best = entry;
                }
            }

            return best;
        }
    }
}
