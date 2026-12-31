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

namespace DataLogLib.Models
{
    /// <summary>
    /// One row of a value mapping table: the raw values from <see cref="From"/> to <see cref="To"/> (both included,
    /// equal for a single value) show as <see cref="Display"/> (a number or a text) in <see cref="Color"/>.
    /// </summary>
    public class ValueMapEntryModel
    {
        public double From { get; set; }
        public double To { get; set; }
        public string Display { get; set; }
        /// <summary>#rrggbb</summary>
        public string Color { get; set; }
    }

    /// <summary>A value mapping table, which any number of data tags can use to show their raw values.</summary>
    public class ValueMapModel
    {
        public int Id { get; set; }
        public string Name { get; set; }
        /// <summary>The data tags that use the table (deleted ones not counted).</summary>
        public int TagCount { get; set; }
        public List<ValueMapEntryModel> Entries { get; set; } = [];
    }
}
