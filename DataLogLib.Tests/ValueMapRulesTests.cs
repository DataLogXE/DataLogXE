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

using DataLogLib.Common;
using DataLogLib.Models;
using Xunit;

namespace DataLogLib.Tests
{
    public class ValueMapRulesTests
    {
        private static ValueMapEntryModel Entry(double from, double to, string display = "x", string color = "#112233")
        {
            return new ValueMapEntryModel { From = from, To = to, Display = display, Color = color };
        }

        [Fact]
        public void Resolve_finds_a_single_value_and_a_range()
        {
            var entries = new[] { Entry(0, 0, "Off"), Entry(1, 1, "On"), Entry(10, 20, "Warm") };

            Assert.Equal("Off", ValueMapRules.Resolve(entries, 0).Display);
            Assert.Equal("On", ValueMapRules.Resolve(entries, 1).Display);
            Assert.Equal("Warm", ValueMapRules.Resolve(entries, 10).Display);
            Assert.Equal("Warm", ValueMapRules.Resolve(entries, 15.5).Display);
            Assert.Equal("Warm", ValueMapRules.Resolve(entries, 20).Display);
        }

        [Fact]
        public void Resolve_returns_null_without_an_entry()
        {
            var entries = new[] { Entry(0, 0), Entry(10, 20) };

            Assert.Null(ValueMapRules.Resolve(entries, 5));
            Assert.Null(ValueMapRules.Resolve(entries, 20.5));
            Assert.Null(ValueMapRules.Resolve(entries, double.NaN));
            Assert.Null(ValueMapRules.Resolve(null, 1));
            Assert.Null(ValueMapRules.Resolve([], 1));
        }

        [Fact]
        public void Resolve_takes_the_range_that_starts_where_two_ranges_meet()
        {
            var entries = new[] { Entry(0, 10, "Low"), Entry(10, 20, "High") };

            Assert.Equal("Low", ValueMapRules.Resolve(entries, 9.99).Display);
            Assert.Equal("High", ValueMapRules.Resolve(entries, 10).Display);
        }

        [Fact]
        public void Resolve_prefers_a_single_value_at_the_end_of_a_range()
        {
            var entries = new[] { Entry(0, 10, "Range"), Entry(10, 10, "Limit"), Entry(0, 0, "Zero") };

            Assert.Equal("Limit", ValueMapRules.Resolve(entries, 10).Display);
            Assert.Equal("Zero", ValueMapRules.Resolve(entries, 0).Display);
            Assert.Equal("Range", ValueMapRules.Resolve(entries, 5).Display);
        }

        [Fact]
        public void Resolve_compares_the_limits_as_the_archive_stores_them()
        {
            // The archive holds 32-bit floats: 0.1 arrives as 0.100000001490116
            var entries = new[] { Entry(0.1, 0.1, "Tenth"), Entry(0.2, 0.3, "Range") };

            Assert.Equal("Tenth", ValueMapRules.Resolve(entries, (float)0.1).Display);
            Assert.Equal("Range", ValueMapRules.Resolve(entries, (float)0.3).Display);
        }

        [Theory]
        [InlineData(0, 10, 5, 15, true)]
        [InlineData(0, 10, 10, 20, false)]
        [InlineData(0, 10, 11, 20, false)]
        [InlineData(0, 10, 2, 3, true)]
        [InlineData(5, 5, 5, 5, true)]
        [InlineData(5, 5, 6, 6, false)]
        [InlineData(0, 10, 5, 5, true)]
        [InlineData(0, 10, 10, 10, false)]
        [InlineData(0, 10, 0, 0, false)]
        public void Overlap_allows_entries_that_only_share_an_end(double from1, double to1, double from2, double to2, bool overlap)
        {
            Assert.Equal(overlap, ValueMapRules.Overlap(Entry(from1, to1), Entry(from2, to2)));
            Assert.Equal(overlap, ValueMapRules.Overlap(Entry(from2, to2), Entry(from1, to1)));
        }

        [Fact]
        public void Validate_trims_the_texts_and_keeps_the_order()
        {
            var (name, entries) = ValueMapRules.Validate("  Mode ", [Entry(1, 1, " On ", "#AABBCC"), Entry(0, 0, "Off")]);

            Assert.Equal("Mode", name);
            Assert.Equal(["On", "Off"], entries.Select(e => e.Display));
            Assert.Equal("#aabbcc", entries[0].Color);
        }

        [Fact]
        public void Validate_refuses_overlapping_ranges()
        {
            var ex = Assert.Throws<ArgumentException>(() => ValueMapRules.Validate("Mode", [Entry(0, 10), Entry(5, 15)]));

            Assert.Equal("Entry 2 overlaps entry 1.", ex.Message);
        }

        [Fact]
        public void Validate_refuses_wrong_entries()
        {
            Assert.Throws<ArgumentException>(() => ValueMapRules.Validate(" ", []));
            Assert.Throws<ArgumentException>(() => ValueMapRules.Validate(new string('n', ValueMapRules.MaxNameLength + 1), []));
            Assert.Throws<ArgumentException>(() => ValueMapRules.Validate("Mode", [Entry(2, 1)]));
            Assert.Throws<ArgumentException>(() => ValueMapRules.Validate("Mode", [Entry(double.NaN, 1)]));
            Assert.Throws<ArgumentException>(() => ValueMapRules.Validate("Mode", [Entry(0, double.PositiveInfinity)]));
            Assert.Throws<ArgumentException>(() => ValueMapRules.Validate("Mode", [Entry(1, 1, " ")]));
            Assert.Throws<ArgumentException>(() => ValueMapRules.Validate("Mode", [Entry(1, 1, "On", "red")]));
            Assert.Throws<ArgumentException>(() => ValueMapRules.Validate("Mode", [null]));
            Assert.Throws<ArgumentException>(() => ValueMapRules.Validate(
                "Mode",
                Enumerable.Range(0, ValueMapRules.MaxEntries + 1).Select(i => Entry(i, i)).ToList()));
        }

        [Fact]
        public void Validate_accepts_a_table_without_entries()
        {
            var (name, entries) = ValueMapRules.Validate("Empty", null);

            Assert.Equal("Empty", name);
            Assert.Empty(entries);
        }
    }
}
